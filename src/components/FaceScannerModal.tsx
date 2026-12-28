// src/components/FaceScannerModal.tsx — Modern Face ID biometric scanning and enrollment HUD
// Works with ANY standard RGB webcam, USB camera, or laptop camera.

import { useState, useEffect, useRef, useCallback } from "react";
import { motion } from "framer-motion";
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
  const streamRef = useRef<MediaStream | null>(null);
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

  // Clean stop of camera (uses ref so dependency identity never changes and
  // never triggers an infinite stop/restart loop inside the init useEffect).
  const cleanupCamera = useCallback(() => {
    if (streamRef.current) {
      stopCamera(streamRef.current);
      streamRef.current = null;
    }
    setStream(null);
  }, []);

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
        streamRef.current = activeStream;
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
        if (streamRef.current === activeStream) {
          streamRef.current = null;
        }
      }
    };
  }, [isOpen, mode, cleanupCamera]);

  // Escape key closes the scanner modal cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        cleanupCamera();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, cleanupCamera, onClose]);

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
    let lastAnalysisTime = 0;
    const dctx = displayCanvas.getContext("2d");

    const loop = () => {
      if (isFinishedRef.current) return;

      // ── 1. Draw a lightweight mirrored preview (capped at 360px wide) ──────
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const scale = Math.min(1, 360 / vw);
        const dw = Math.max(1, Math.round(vw * scale));
        const dh = Math.max(1, Math.round(vh * scale));

        if (displayCanvas.width !== dw || displayCanvas.height !== dh) {
          displayCanvas.width = dw;
          displayCanvas.height = dh;
        }

        if (dctx) {
          dctx.save();
          dctx.translate(dw, 0);
          dctx.scale(-1, 1);
          dctx.drawImage(video, 0, 0, dw, dh);
          dctx.restore();
        }

        // ── 2. Throttle biometric analysis to ~12 Hz so UI stays silky smooth ─
        const now = performance.now();
        if (now - lastAnalysisTime >= 80) {
          lastAnalysisTime = now;
          const res = processVideoFrame(video, analysisCanvas);

          // Dark-feed detection (luminance < 10 = likely black feed)
          if (res.luminance < 10) {
            darkCountRef.current += 1;
            if (darkCountRef.current > 12) {
              setIsDarkFeed((prev) => (prev ? prev : true));
            }
          } else {
            darkCountRef.current = 0;
            setIsDarkFeed((prev) => (prev ? false : prev));
          }

          const centeredAndDetected = res.detected && res.isCentered;
          setFaceDetected((prev) => (prev === centeredAndDetected ? prev : centeredAndDetected));

          if (centeredAndDetected && res.descriptor) {
            if (mode === "enroll") {
              if (now - lastSampleTimeRef.current >= 60) {
                lastSampleTimeRef.current = now;
                collectedSamplesRef.current.push(res.descriptor);
                const count = collectedSamplesRef.current.length;
                const pct = Math.min(100, Math.round((count / 6) * 100));
                setProgress(pct);
                setStatusText(`Scanning facial geometry… (${pct}%)`);
                if (count >= 6) {
                  isFinishedRef.current = true;
                  finishEnrollment();
                  return;
                }
              }
            } else if (enrolledTemplateRef.current) {
              const enrolledVec = enrolledTemplateRef.current.descriptor;
              const sim = computeFaceSimilarity(res.descriptor, enrolledVec);
              if (sim >= 0.82) {
                if (now - lastSampleTimeRef.current >= 50) {
                  lastSampleTimeRef.current = now;
                  consecutiveMatchesRef.current += 1;
                  const matchPct = Math.min(100, Math.round((consecutiveMatchesRef.current / 2) * 100));
                  setProgress(matchPct);
                  setStatusText(`Verifying identity… (${Math.round(sim * 100)}% match)`);
                  if (consecutiveMatchesRef.current >= 2) {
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
          } else if (!res.detected) {
            if (mode === "verify") {
              consecutiveMatchesRef.current = 0;
              setProgress(0);
            }
            setStatusText("Position face in the circle");
          } else if (!res.isCentered) {
            setStatusText("Center your face in the circle");
          }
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
        streamRef.current = newStream;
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
      streamRef.current = newStream;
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

  const ringRadius = compact ? 56 : 94;
  const ringCenter = compact ? 64 : 104;
  const ringSize = ringCenter * 2;
  const ringStroke = compact ? 3 : 4;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={defaultTitle}
      onClick={() => {
        cleanupCamera();
        onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        onClick={(e) => e.stopPropagation()}
        className={`w-full glass-card border border-[var(--border)] shadow-2xl bg-[var(--bg-elev)] text-[var(--text)] flex flex-col items-center text-center relative overflow-hidden ${
          compact ? "max-w-[310px] p-4 rounded-2xl" : "max-w-sm p-6 rounded-3xl"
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
          <div className="flex items-center gap-2 mb-1.5 pr-6 pl-6">
            <ScanFace className={`text-[var(--accent)] shrink-0 ${compact ? "w-4 h-4" : "w-5 h-5"}`} />
            <h3 className={`font-bold text-[var(--text)] ${compact ? "text-sm" : "text-base"}`}>
              {defaultTitle}
            </h3>
          </div>
          <p className={`text-[var(--text-dim)] max-w-[280px] leading-relaxed ${compact ? "text-[10px] mb-2" : "text-xs mb-4"}`}>
            {defaultDesc}
          </p>

          {/* Hidden analysis canvas */}
          <canvas ref={canvasRef} className="hidden" />

          {/* Camera Scanner Viewport */}
          <div
            className={`relative rounded-full overflow-hidden border-2 border-[var(--border)] bg-black flex items-center justify-center shadow-inner shrink-0 ${
              compact ? "w-32 h-32 my-1" : "w-52 h-52 my-2"
            }`}
            style={{ clipPath: "circle(50% at 50% 50%)" }}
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
                {/* Keep <video> mounted inside the visible circular viewport (never
                    off-screen or opacity: 0) so Chromium/WebView2 never culls or
                    suspends frame decoding. The mirrored canvas paints directly on top. */}
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    transform: "scaleX(-1)",
                    borderRadius: "50%",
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
                    zIndex: 1,
                  }}
                />

                {/* Biometric Circular HUD Radar Overlay */}
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
                  {/* Outer Progress Ring SVG (explicit viewBox keeps ring perfectly centered) */}
                  <svg
                    viewBox={`0 0 ${ringSize} ${ringSize}`}
                    className="w-full h-full transform -rotate-90"
                  >
                    <circle
                      cx={ringCenter}
                      cy={ringCenter}
                      r={ringRadius}
                      stroke="currentColor"
                      strokeWidth={ringStroke}
                      fill="transparent"
                      className="text-[var(--border)] opacity-35"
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
                      className="text-[var(--accent)] transition-all duration-150"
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
              className="mt-2.5 px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--border)] text-[var(--text)] text-[11px] flex items-center gap-2 max-w-[280px] text-left leading-snug"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-[var(--text)]" />
              <span>Camera feed is black. Check if your laptop webcam privacy shutter/slider is open!</span>
            </motion.div>
          )}

          {/* Status Feedback */}
          <div className={`font-medium text-[var(--text)] flex items-center justify-center leading-snug px-2 ${compact ? "mt-2 min-h-[20px] text-[11px]" : "mt-3 min-h-[24px] text-xs"}`}>
            {isSuccess ? (
              <span className="text-[var(--success)] flex items-center gap-1.5 font-semibold">
                <Check className={compact ? "w-3.5 h-3.5" : "w-4 h-4"} />
                <span>{statusText}</span>
              </span>
            ) : (
              <span className="text-[var(--text-dim)] flex items-center gap-1.5">
                {faceDetected ? (
                  <span className="w-2 h-2 rounded-full bg-[var(--success)] animate-pulse shrink-0" />
                ) : (
                  <RefreshCw className={`animate-spin text-[var(--accent)] shrink-0 ${compact ? "w-2.5 h-2.5" : "w-3 h-3"}`} />
                )}
                <span>{statusText}</span>
              </span>
            )}
          </div>

          {/* Camera Controls (Switch / Refresh) */}
          {!isSuccess && (
            <div className="mt-2.5 flex items-center justify-center gap-2">
              {cameras.length > 1 ? (
                <div className="flex items-center gap-1.5 bg-[var(--bg)] border border-[var(--border)] px-3 py-1.5 rounded-xl shadow-sm">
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
                  className="text-[11px] text-[var(--text-dim)] hover:text-[var(--text)] flex items-center gap-1.5 transition px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  title="Reconnect webcam"
                >
                  <RefreshCw className="w-3 h-3 text-[var(--accent)]" />
                  <span>Refresh Camera</span>
                </button>
              )}
            </div>
          )}

          {/* Fallback Cancel button */}
          <div className={`w-full flex items-center justify-center ${compact ? "mt-2.5" : "mt-4"}`}>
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
  );
}
