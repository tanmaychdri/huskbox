// src/components/FaceScannerModal.tsx — Modern Face ID biometric scanning and enrollment HUD
// Works with ANY standard RGB webcam, USB camera, or laptop camera.

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, ScanFace, AlertCircle, RefreshCw, Camera } from "lucide-react";
import {
  stopCamera,
  getAvailableCameras,
  processVideoFrame,
  computeFaceSimilarity,
  averageDescriptors,
  generateFaceToken,
  type EnrolledFaceTemplate,
  type CameraDevice,
} from "@/lib/faceId";
import {
  vaultSetFaceId,
  vaultUnlockFaceId,
  vaultGetFaceTemplate,
} from "@/lib/tauri";

interface FaceScannerModalProps {
  isOpen: boolean;
  mode: "enroll" | "verify";
  onClose: () => void;
  onSuccess: () => void;
  compact?: boolean;
  title?: string;
  description?: string;
}

export function FaceScannerModal({
  isOpen,
  mode,
  onClose,
  onSuccess,
  compact = false,
  title,
  description,
}: FaceScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // canvasRef = hidden analysis canvas (160x120, processVideoFrame reads from here)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // displayCanvasRef = the visible mirrored camera feed shown to the user.
  // We draw video frames here instead of rendering a <video> element because
  // WebView2 on transparent Tauri windows silently drops the video compositor
  // layer — the decoder runs but nothing is painted. Canvas 2D always renders.
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [activeCameraId, setActiveCameraId] = useState<string>("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("Initializing camera…");
  const [progress, setProgress] = useState(0); // 0 to 100
  const [faceDetected, setFaceDetected] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isDarkFeed, setIsDarkFeed] = useState(false);

  // Enrollment sample collection
  const collectedSamplesRef = useRef<number[][]>([]);
  // Verification enrolled template
  const enrolledTemplateRef = useRef<EnrolledFaceTemplate | null>(null);
  const consecutiveMatchesRef = useRef<number>(0);
  const isFinishedRef = useRef(false);
  const darkCountRef = useRef(0);
  const lastSampleTimeRef = useRef(0);

  // Clean stop of camera
  const cleanupCamera = useCallback(() => {
    if (stream) {
      stopCamera(stream);
      setStream(null);
    }
  }, [stream]);

  // Start camera and setup on modal open
  useEffect(() => {
    if (!isOpen) {
      cleanupCamera();
      setProgress(0);
      setIsSuccess(false);
      setIsDarkFeed(false);
      setCameraError(null);
      isFinishedRef.current = false;
      consecutiveMatchesRef.current = 0;
      collectedSamplesRef.current = [];
      darkCountRef.current = 0;
      lastSampleTimeRef.current = 0;
      return;
    }

    let activeStream: MediaStream | null = null;
    let isCancelled = false;

    async function init() {
      try {
        setCameraError(null);
        setIsDarkFeed(false);
        darkCountRef.current = 0;
        setStatusText("Requesting webcam access…");

        // If in verify mode, load enrolled template
        if (mode === "verify") {
          const raw = await vaultGetFaceTemplate();
          if (!raw) {
            setCameraError("No Face ID profile enrolled yet. Please set up Face ID first.");
            return;
          }
          enrolledTemplateRef.current = JSON.parse(raw);
        }

        // Acquire the stream WITHOUT passing the video element — the video element
        // may not be in the DOM yet (first render) so srcObject would be lost.
        // The useEffect below handles attaching the stream once both are ready.
        const { getWebcamStream } = await import("@/lib/faceId");
        activeStream = await getWebcamStream();
        if (isCancelled) {
          stopCamera(activeStream);
          return;
        }
        setStream(activeStream);

        // Enumerate devices once permission is active to get complete labels
        const devs = await getAvailableCameras();
        setCameras(devs);

        const activeTrack = activeStream.getVideoTracks()[0];
        const currentDevId = activeTrack?.getSettings()?.deviceId || "";
        if (currentDevId) {
          setActiveCameraId(currentDevId);
        } else if (devs.length > 0) {
          setActiveCameraId(devs[0].deviceId);
        }

        setStatusText(
          mode === "enroll"
            ? "Position your face in the circle"
            : "Looking for your face to unlock…"
        );
      } catch (err: unknown) {
        console.error("Camera access error:", err);
        const errMessage =
          err instanceof Error
            ? `${err.name}: ${err.message}`
            : typeof err === "string"
            ? err
            : "Could not access webcam.";
        setCameraError(errMessage);
      }
    }

    init();

    return () => {
      isCancelled = true;
      if (activeStream) {
        stopCamera(activeStream);
      }
    };
  }, [isOpen, mode, cleanupCamera]);

  // Master rAF loop — draws mirrored frames to the visible display canvas AND
  // runs biometric analysis. One loop replaces both the old stream-attach
  // useEffect and the separate scanFrame useEffect.
  useEffect(() => {
    if (!isOpen || !stream || cameraError || isSuccess) return;

    const video = videoRef.current;
    const displayCanvas = displayCanvasRef.current;
    const analysisCanvas = canvasRef.current;
    if (!video || !displayCanvas || !analysisCanvas) return;

    // Attach stream to the hidden video element
    if (video.srcObject !== stream) {
      video.defaultMuted = true;
      video.muted = true;
      video.srcObject = stream;
      video.play().catch(() => {});
    }

    let animId: number;

    const loop = () => {
      if (isFinishedRef.current) return;

      // ── 1. Draw the mirrored frame to the visible display canvas ──────────
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;

        if (displayCanvas.width !== vw || displayCanvas.height !== vh) {
          displayCanvas.width = vw;
          displayCanvas.height = vh;
        }

        const dctx = displayCanvas.getContext("2d");
        if (dctx) {
          // Mirror horizontally (selfie view)
          dctx.save();
          dctx.translate(vw, 0);
          dctx.scale(-1, 1);
          dctx.drawImage(video, 0, 0, vw, vh);
          dctx.restore();
        }

        // ── 2. Run biometric analysis ───────────────────────────────────────
        const res = processVideoFrame(video, analysisCanvas);

        // Dark-feed detection (luminance < 10 = likely black feed)
        if (res.luminance < 10) {
          darkCountRef.current += 1;
          if (darkCountRef.current > 25) {
            setIsDarkFeed((prev) => (prev ? prev : true));
          }
        } else {
          darkCountRef.current = 0;
          setIsDarkFeed((prev) => (prev ? false : prev));
        }

        setFaceDetected(res.detected && res.isCentered);

        const now = performance.now();

        if (res.detected && res.isCentered && res.descriptor) {
          if (mode === "enroll") {
            if (now - lastSampleTimeRef.current >= 90) {
              lastSampleTimeRef.current = now;
              collectedSamplesRef.current.push(res.descriptor);
              const count = collectedSamplesRef.current.length;
              const pct = Math.min(100, Math.round((count / 12) * 100));
              setProgress(pct);
              setStatusText(`Scanning facial geometry… (${pct}%)`);
              if (count >= 12) {
                isFinishedRef.current = true;
                finishEnrollment();
                return;
              }
            }
          } else {
            if (enrolledTemplateRef.current) {
              const enrolledVec = enrolledTemplateRef.current.descriptor;
              const sim = computeFaceSimilarity(res.descriptor, enrolledVec);
              if (sim >= 0.82) {
                if (now - lastSampleTimeRef.current >= 80) {
                  lastSampleTimeRef.current = now;
                  consecutiveMatchesRef.current += 1;
                  const matchPct = Math.min(100, Math.round((consecutiveMatchesRef.current / 4) * 100));
                  setProgress(matchPct);
                  setStatusText(`Verifying identity… (${Math.round(sim * 100)}% match)`);
                  if (consecutiveMatchesRef.current >= 4) {
                    isFinishedRef.current = true;
                    finishVerification();
                    return;
                  }
                }
              } else {
                consecutiveMatchesRef.current = Math.max(0, consecutiveMatchesRef.current - 1);
                setProgress(0);
                setStatusText("Face not recognized. Look directly at the camera.");
              }
            }
          }
        } else if (!res.detected) {
          if (mode === "verify") {
            consecutiveMatchesRef.current = 0;
            setProgress(0);
          }
          setStatusText("Position face in the circle");
        } else if (!res.isCentered) {
          setStatusText("Center your face in the circle");
        }
      } else {
        // Video not yet ready — kick play if stalled
        if (video.paused) video.play().catch(() => {});
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [isOpen, stream, cameraError, isSuccess, mode]);

  // Switch camera device — acquires the stream only; useEffect handles DOM attachment
  const switchCamera = useCallback(
    async (deviceId: string) => {
      cleanupCamera();
      setActiveCameraId(deviceId);
      setProgress(0);
      darkCountRef.current = 0;
      setIsDarkFeed(false);
      setStatusText("Switching camera…");

      try {
        const { getWebcamStream } = await import("@/lib/faceId");
        const newStream = await getWebcamStream(deviceId);
        setStream(newStream);
        setStatusText(
          mode === "enroll"
            ? "Position your face in the circle"
            : "Looking for your face to unlock…"
        );
      } catch (err) {
        console.error("Error switching camera:", err);
        setCameraError("Could not switch to selected camera.");
      }
    },
    [cleanupCamera, mode]
  );

  // Restart camera connection — acquires stream only; useEffect handles DOM attachment
  const restartCamera = useCallback(async () => {
    cleanupCamera();
    setCameraError(null);
    setProgress(0);
    darkCountRef.current = 0;
    setIsDarkFeed(false);
    setStatusText("Reconnecting camera…");
    try {
      const { getWebcamStream } = await import("@/lib/faceId");
      const newStream = await getWebcamStream(activeCameraId || undefined);
      setStream(newStream);
      const devs = await getAvailableCameras();
      setCameras(devs);
      setStatusText(
        mode === "enroll"
          ? "Position your face in the circle"
          : "Looking for your face to unlock…"
      );
    } catch (err: unknown) {
      console.error("Error restarting camera:", err);
      const errMessage =
        err instanceof Error
          ? `${err.name}: ${err.message}`
          : typeof err === "string"
          ? err
          : "Failed to reconnect camera.";
      setCameraError(errMessage);
    }
  }, [cleanupCamera, activeCameraId, mode]);



  // Complete enrollment
  const finishEnrollment = async () => {
    try {
      setStatusText("Finalizing biometric key encryption…");
      const masterDescriptor = averageDescriptors(collectedSamplesRef.current);
      const faceToken = generateFaceToken();

      const templateObj: EnrolledFaceTemplate = {
        version: 1,
        descriptor: masterDescriptor,
        faceToken,
        enrolledAt: new Date().toISOString(),
      };

      await vaultSetFaceId(faceToken, JSON.stringify(templateObj));
      setIsSuccess(true);
      setStatusText("Face ID enrolled successfully!");
      cleanupCamera();

      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1200);
    } catch (err: unknown) {
      console.error("Enrollment failed:", err);
      setCameraError(typeof err === "string" ? err : "Failed to store biometric profile.");
      isFinishedRef.current = false;
    }
  };

  // Complete verification
  const finishVerification = async () => {
    try {
      if (!enrolledTemplateRef.current) return;
      setStatusText("Biometric match confirmed! Decrypting vault…");
      await vaultUnlockFaceId(enrolledTemplateRef.current.faceToken);

      setIsSuccess(true);
      cleanupCamera();

      setTimeout(() => {
        onSuccess();
        onClose();
      }, 700);
    } catch (err: unknown) {
      console.error("Verification failed:", err);
      setCameraError(typeof err === "string" ? err : "Biometric token verification failed.");
      isFinishedRef.current = false;
    }
  };

  if (!isOpen) return null;

  const defaultTitle =
    title || (mode === "enroll" ? "Setup Face ID" : "Face ID Quick Unlock");
  const defaultDesc =
    description ||
    (mode === "enroll"
      ? "Works with any laptop camera or webcam. Your biometric data is encrypted locally on this device."
      : "Glance at the camera to decrypt your vault and authorize autofill.");

  const ringRadius = compact ? 58 : 96;
  const ringCenter = compact ? 64 : 104;
  const ringStroke = compact ? 3 : 4;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <AnimatePresence>
      <div className={`fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-md`}>
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.2 }}
          className={`w-full glass-card border border-[var(--border)] shadow-2xl bg-[var(--bg-elev)] text-[var(--text)] flex flex-col items-center text-center relative overflow-hidden ${
            compact ? "max-w-[310px] p-3.5 rounded-2xl" : "max-w-sm p-6 rounded-3xl"
          }`}
        >
          {/* Close button */}
          <button
            type="button"
            onClick={() => {
              cleanupCamera();
              onClose();
            }}
            className={`absolute rounded-xl text-[var(--text-dim)] hover:text-[var(--text)] hover:bg-[var(--bg-hover)] transition cursor-pointer z-20 ${
              compact ? "top-2.5 right-2.5 p-1.5" : "top-4 right-4 p-2"
            }`}
            aria-label="Close"
          >
            <X className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />
          </button>

          {/* Title */}
          <div className="flex items-center gap-2 mb-1">
            <ScanFace className={`text-[var(--accent)] ${compact ? "w-4 h-4" : "w-5 h-5"}`} />
            <h3 className={`font-bold text-[var(--text)] ${compact ? "text-sm" : "text-base"}`}>
              {defaultTitle}
            </h3>
          </div>
          <p className={`text-[var(--text-dim)] max-w-[280px] leading-tight ${compact ? "text-[10px] mb-2" : "text-xs mb-4"}`}>
            {defaultDesc}
          </p>

          {/* Hidden analysis canvas */}
          <canvas ref={canvasRef} className="hidden" />

          {/* Camera Scanner Viewport */}
          <div
            className={`relative rounded-full overflow-hidden border-2 border-[var(--border)] bg-black flex items-center justify-center shadow-inner ${
              compact ? "w-32 h-32 my-1" : "w-52 h-52 my-2"
            }`}
          >
            {cameraError ? (
              <div className="p-3 flex flex-col items-center justify-center gap-2 text-[var(--text)] text-center z-20">
                <AlertCircle className={compact ? "w-6 h-6" : "w-8 h-8"} />
                <span className="text-[10px] leading-tight max-w-[170px]">
                  {cameraError.toLowerCase().includes("in use") ||
                  cameraError.toLowerCase().includes("notreadable")
                    ? "Camera is currently in use by another app (e.g. Windows Camera). Close it and click Retry."
                    : cameraError}
                </span>
                <button
                  type="button"
                  onClick={restartCamera}
                  className="mt-1 px-3 py-1 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-[11px] font-medium hover:opacity-90 transition flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Camera</span>
                </button>
              </div>
            ) : isSuccess ? (
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex flex-col items-center gap-1.5 text-[var(--success)] z-20"
              >
                <div
                  className={`rounded-full bg-[var(--success)]/20 border-2 border-[var(--success)] flex items-center justify-center ${
                    compact ? "w-12 h-12" : "w-16 h-16"
                  }`}
                >
                  <Check className={compact ? "w-6 h-6" : "w-8 h-8"} />
                </div>
                <span className="text-[11px] font-bold">Verified</span>
              </motion.div>
            ) : (
              <>
                {/* Hidden video element — decodes the stream but is never
                    rendered visually. WebView2 on transparent Tauri windows
                    silently drops <video> compositor layers; instead we draw
                    each decoded frame into the visible displayCanvas below. */}
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    // IMPORTANT: display:none suspends WebView2/Chromium video
                    // decoding — ctx.drawImage() on a suspended decoder returns
                    // black frames. Keep the element in the render tree by moving
                    // it off-screen instead, so decoding stays active.
                    position: "fixed",
                    top: "-9999px",
                    left: "-9999px",
                    width: "1px",
                    height: "1px",
                    opacity: 0,
                    pointerEvents: "none",
                  }}
                />

                {/* Visible camera feed canvas — drawn to via rAF in the
                    master loop above. Mirrors the frame (selfie view). */}
                <canvas
                  ref={displayCanvasRef}
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    borderRadius: "50%",
                  }}
                />

                {/* Biometric Circular HUD Radar Overlay */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
                  {/* Outer Progress Ring SVG */}
                  <svg className="w-full h-full transform -rotate-90">
                    <circle
                      cx={ringCenter}
                      cy={ringCenter}
                      r={ringRadius}
                      stroke="currentColor"
                      strokeWidth={ringStroke}
                      fill="transparent"
                      className="text-[var(--border)] opacity-30"
                    />
                    <circle
                      cx={ringCenter}
                      cy={ringCenter}
                      r={ringRadius}
                      stroke="currentColor"
                      strokeWidth={ringStroke}
                      fill="transparent"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={
                        ringCircumference * (1 - progress / 100)
                      }
                      strokeLinecap="round"
                      className="text-[var(--accent)] transition-all duration-200"
                    />
                  </svg>

                  {/* Center Target Brackets */}
                  <div
                    className={`absolute rounded-full border-2 border-dashed transition-all duration-300 ${
                      compact ? "w-20 h-20" : "w-36 h-36"
                    } ${
                      faceDetected
                        ? "border-[var(--success)] scale-100"
                        : "border-[var(--accent)]/50 scale-95"
                    }`}
                  />

                  {/* Scanning sweep line */}
                  <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent animate-pulse" />
                </div>
              </>
            )}
          </div>

          {/* Dark Feed Privacy Shutter Warning */}
          {isDarkFeed && !cameraError && !isSuccess && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-1 px-3 py-1.5 rounded-xl bg-[var(--bg-hover)] border border-[var(--border)] text-[var(--text)] text-[11px] flex items-center gap-2 max-w-[280px] text-left leading-tight"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-[var(--text)]" />
              <span>Camera feed is black. Check if your laptop webcam privacy shutter/slider is open!</span>
            </motion.div>
          )}

          {/* Status Feedback */}
          <div className={`text-xs font-medium text-[var(--text)] flex items-center justify-center ${compact ? "mt-1.5 h-5 text-[11px]" : "mt-2.5 h-6"}`}>
            {isSuccess ? (
              <span className="text-[var(--success)] flex items-center gap-1.5 font-semibold">
                <Check className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />
                <span>{statusText}</span>
              </span>
            ) : (
              <span className="text-[var(--text-dim)] flex items-center gap-1.5">
                {faceDetected ? (
                  <span className="w-2 h-2 rounded-full bg-[var(--success)] animate-pulse" />
                ) : (
                  <RefreshCw className={`animate-spin text-[var(--accent)] ${compact ? "w-2.5 h-2.5" : "w-3 h-3"}`} />
                )}
                <span>{statusText}</span>
              </span>
            )}
          </div>

          {/* Camera Controls (Switch / Refresh) */}
          {!isSuccess && (
            <div className="mt-2 flex items-center justify-center gap-2">
              {cameras.length > 1 ? (
                <div className="flex items-center gap-1.5 bg-[var(--bg-card)] border border-[var(--border)] px-2.5 py-1 rounded-xl shadow-sm">
                  <Camera className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                  <select
                    value={activeCameraId}
                    onChange={(e) => switchCamera(e.target.value)}
                    className="bg-transparent text-[11px] text-[var(--text)] focus:outline-none cursor-pointer max-w-[200px] truncate"
                    title="Switch camera device"
                  >
                    {cameras.map((c, i) => (
                      <option
                        key={c.deviceId || i}
                        value={c.deviceId}
                        className="bg-[var(--bg-elev)] text-[var(--text)]"
                      >
                        {c.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={restartCamera}
                  className="text-[10px] text-[var(--text-dim)] hover:text-[var(--text)] flex items-center gap-1 transition px-2.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] cursor-pointer"
                  title="Reconnect webcam"
                >
                  <RefreshCw className="w-3 h-3 text-[var(--accent)]" />
                  <span>Refresh Camera</span>
                </button>
              )}
            </div>
          )}

          {/* Fallback Cancel button */}
          <div className={`w-full flex items-center justify-center ${compact ? "mt-2" : "mt-4"}`}>
            <button
              type="button"
              onClick={() => {
                cleanupCamera();
                onClose();
              }}
              className="text-[11px] text-[var(--text-dim)] hover:text-[var(--text)] transition underline underline-offset-4 cursor-pointer"
            >
              {mode === "enroll" ? "Cancel" : "Use Master Password or PIN instead"}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
