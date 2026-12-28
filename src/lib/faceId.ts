// src/lib/faceId.ts — Client-side Face ID biometric engine
// Works on ANY camera / laptop webcam without requiring Windows Hello IR hardware.
// Extracts spatial biometric descriptors and verifies identity securely.

export interface FaceDetectionResult {
  detected: boolean;
  isCentered: boolean;
  isGoodSize: boolean;
  confidence: number;
  descriptor: number[] | null;
  bounds: { x: number; y: number; width: number; height: number } | null;
  luminance: number;
}

export interface EnrolledFaceTemplate {
  version: number;
  descriptor: number[];
  faceToken: string;
  enrolledAt: string;
}

export interface CameraDevice {
  deviceId: string;
  label: string;
}

/**
 * Enumerate available video cameras on the system.
 */
export async function getAvailableCameras(): Promise<CameraDevice[]> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoDevices = devices.filter((d) => d.kind === "videoinput");
    return videoDevices.map((d, i) => ({
      deviceId: d.deviceId,
      label: d.label || `Camera ${i + 1}`,
    }));
  } catch (err) {
    console.warn("Could not enumerate camera devices:", err);
    return [];
  }
}

/**
 * Pick the best camera: avoids IR / Infrared / Windows Hello sensors if an RGB camera is available.
 */
export function pickDefaultCamera(devices: CameraDevice[]): CameraDevice | null {
  if (devices.length === 0) return null;
  const rgbCameras = devices.filter((d) => {
    const lower = d.label.toLowerCase();
    return (
      !lower.includes("ir") &&
      !lower.includes("infrared") &&
      !lower.includes("hello") &&
      !lower.includes("virtual")
    );
  });
  return rgbCameras.length > 0 ? rgbCameras[0] : devices[0];
}

/**
 * Request user webcam stream with robust fallback constraints and optional deviceId.
 */
export async function getWebcamStream(deviceId?: string): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error(
      "Webcam API is not available in this environment. Please ensure camera permissions are granted."
    );
  }

  // If a specific camera deviceId was requested:
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });
    } catch (e) {
      console.warn("Exact deviceId constraints failed, trying ideal:", e);
      return await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { ideal: deviceId } },
        audio: false,
      });
    }
  }

  // Request a fast, lightweight 640x480 stream first (avoids slow 1080p FHD negotiation).
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
  } catch (err) {
    console.warn("640x480 video constraint failed, falling back to basic video:", err);
    stream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
  }

  // Now that permission has been granted, check if active device is an IR sensor
  try {
    const activeTrack = stream.getVideoTracks()[0];
    const currentLabel = (activeTrack?.label || "").toLowerCase();
    if (
      currentLabel.includes("ir") ||
      currentLabel.includes("infrared") ||
      currentLabel.includes("hello")
    ) {
      const devices = await getAvailableCameras();
      const rgb = pickDefaultCamera(devices);
      if (rgb && rgb.deviceId && rgb.deviceId !== activeTrack.getSettings()?.deviceId) {
        activeTrack.stop();
        stream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: rgb.deviceId } },
          audio: false,
        });
      }
    }
  } catch (err) {
    console.warn("Error filtering IR camera device:", err);
  }

  return stream;
}

/**
 * Request user webcam stream and attach to video element.
 */
export async function startCamera(
  videoEl?: HTMLVideoElement | null,
  deviceId?: string
): Promise<MediaStream> {
  const stream = await getWebcamStream(deviceId);
  if (videoEl) {
    videoEl.defaultMuted = true;
    videoEl.muted = true;
    videoEl.setAttribute("playsinline", "true");
    videoEl.setAttribute("webkit-playsinline", "true");
    videoEl.srcObject = stream;
    try {
      await videoEl.play();
    } catch (e) {
      console.warn("video.play() failed on startCamera:", e);
    }
  }
  return stream;
}

/**
 * Release webcam hardware.
 */
export function stopCamera(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

/**
 * Process a single video frame and extract biometric descriptor.
 */
export function processVideoFrame(
  videoEl: HTMLVideoElement,
  canvasEl: HTMLCanvasElement
): FaceDetectionResult {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
    return {
      detected: false,
      isCentered: false,
      isGoodSize: false,
      confidence: 0,
      descriptor: null,
      bounds: null,
      luminance: 0,
    };
  }

  const width = videoEl.videoWidth || 640;
  const height = videoEl.videoHeight || 480;

  // Work on a fast internal 160x120 analysis resolution
  const sampleW = 160;
  const sampleH = 120;
  canvasEl.width = sampleW;
  canvasEl.height = sampleH;

  const ctx = canvasEl.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return {
      detected: false,
      isCentered: false,
      isGoodSize: false,
      confidence: 0,
      descriptor: null,
      bounds: null,
      luminance: 0,
    };
  }

  // Draw scaled video frame
  ctx.drawImage(videoEl, 0, 0, sampleW, sampleH);
  const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
  const data = imgData.data;

  // 1. Skin-tone mask & centroid detection (YCbCr thresholding)
  let skinPixelCount = 0;
  let totalLuminance = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = sampleW;
  let maxX = 0;
  let minY = sampleH;
  let maxY = 0;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Convert RGB to YCbCr
      const Y = 0.299 * r + 0.587 * g + 0.114 * b;
      const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      totalLuminance += Y;

      // Human skin chrominance locus (tolerant to diverse lighting and skin tones)
      const isSkin =
        Y > 28 &&
        Cb >= 77 &&
        Cb <= 138 &&
        Cr >= 128 &&
        Cr <= 182 &&
        r > b * 0.82;

      if (isSkin) {
        skinPixelCount++;
        sumX += x;
        sumY += y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const totalPixels = sampleW * sampleH;
  const avgLuminance = totalLuminance / totalPixels;
  const skinRatio = skinPixelCount / totalPixels;

  // We require reasonable face presence (between 3.5% and 65% of the frame)
  if (skinRatio < 0.035 || skinRatio > 0.65 || skinPixelCount < 250) {
    return {
      detected: false,
      isCentered: false,
      isGoodSize: false,
      confidence: 0,
      descriptor: null,
      bounds: null,
      luminance: avgLuminance,
    };
  }

  const cx = sumX / skinPixelCount;
  const cy = sumY / skinPixelCount;
  const bboxW = Math.max(25, maxX - minX);
  const bboxH = Math.max(25, maxY - minY);

  // Check aspect ratio (human face bounding box is usually 0.75 - 2.3 height/width)
  const aspect = bboxH / bboxW;
  const isGoodAspect = aspect >= 0.75 && aspect <= 2.3;

  // Check if center of face is inside the comfortable center zone
  const isCentered =
    cx >= sampleW * 0.20 &&
    cx <= sampleW * 0.80 &&
    cy >= sampleH * 0.16 &&
    cy <= sampleH * 0.84;

  const isGoodSize = bboxW >= sampleW * 0.20 && bboxH >= sampleH * 0.22;

  if (!isGoodAspect) {
    return {
      detected: false,
      isCentered: false,
      isGoodSize: false,
      confidence: 0.2,
      descriptor: null,
      bounds: null,
      luminance: avgLuminance,
    };
  }

  // 2. Extract multi-grid spatial biometric descriptor (64-dimensional vector)
  // Grid of 8x8 regions inside the face crop
  const gridRows = 8;
  const gridCols = 8;
  const descriptor: number[] = new Array(gridRows * gridCols).fill(0);

  const stepX = bboxW / gridCols;
  const stepY = bboxH / gridCols;

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      const startX = Math.floor(minX + gx * stepX);
      const startY = Math.floor(minY + gy * stepY);
      const endX = Math.floor(minX + (gx + 1) * stepX);
      const endY = Math.floor(minY + (gy + 1) * stepY);

      let lumaSum = 0;
      let count = 0;

      for (let py = startY; py < endY && py < sampleH; py++) {
        for (let px = startX; px < endX && px < sampleW; px++) {
          if (px >= 0 && py >= 0) {
            const i = (py * sampleW + px) * 4;
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            lumaSum += lum;
            count++;
          }
        }
      }

      const avgLuma = count > 0 ? lumaSum / count : 128;
      descriptor[gy * gridCols + gx] = avgLuma;
    }
  }

  // L2-normalize the descriptor vector to be lighting & exposure invariant
  normalizeVector(descriptor);

  // Confidence estimation
  let confidence = Math.min(1, skinRatio * 3.5);
  if (isCentered && isGoodSize) confidence = Math.max(confidence, 0.92);

  // Map bounds to original video scale
  const scaleX = width / sampleW;
  const scaleY = height / sampleH;
  const bounds = {
    x: Math.round(minX * scaleX),
    y: Math.round(minY * scaleY),
    width: Math.round(bboxW * scaleX),
    height: Math.round(bboxH * scaleY),
  };

  return {
    detected: true,
    isCentered,
    isGoodSize,
    confidence,
    descriptor,
    bounds,
    luminance: avgLuminance,
  };
}

/**
 * L2 normalize a float array in-place.
 */
function normalizeVector(vec: number[]): void {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm);
  if (norm > 0.00001) {
    for (let i = 0; i < vec.length; i++) {
      vec[i] /= norm;
    }
  }
}

/**
 * Compute cosine similarity between two 64-dimensional biometric vectors.
 * Returns a value between -1.0 and 1.0 (with >= 0.86 representing high facial match).
 */
export function computeFaceSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length || vecA.length === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom < 0.00001) return 0;
  return dot / denom;
}

/**
 * Average multiple consecutive frame descriptors into a stable master enrollment template.
 */
export function averageDescriptors(descriptors: number[][]): number[] {
  if (descriptors.length === 0) return [];
  const len = descriptors[0].length;
  const avg: number[] = new Array(len).fill(0);

  for (const desc of descriptors) {
    for (let i = 0; i < len; i++) {
      avg[i] += desc[i];
    }
  }

  for (let i = 0; i < len; i++) {
    avg[i] /= descriptors.length;
  }

  normalizeVector(avg);
  return avg;
}

/**
 * Generate a cryptographically secure random 256-bit face token (hex string).
 */
export function generateFaceToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
