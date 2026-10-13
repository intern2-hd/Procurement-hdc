"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  X,
  Flashlight,
  FlashlightOff,
  CheckCircle,
  AlertCircle,
  Loader2,
  RefreshCw,
} from "lucide-react";

interface CameraBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
  ticketId?: number;
  title?: string;
}

export default function CameraBarcodeScannerModal({
  isOpen,
  onClose,
  onScan,
  ticketId,
  title = "Scan Carton Barcode",
}: CameraBarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState<string>("");

  const detectorRef = useRef<any>(null);
  const animationFrameRef = useRef<number | null>(null);
  const scanCoolDownRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCameraError(null);
      setLastScannedCode(null);
      setManualCode("");
      return;
    }

    startCamera();

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(null);
    setIsDetecting(true);

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error(
          "Camera access is not supported on this browser or requires HTTPS."
        );
      }

      // Check BarcodeDetector support
      if ("BarcodeDetector" in window) {
        try {
          const supportedFormats = await (window as any).BarcodeDetector.getSupportedFormats();
          detectorRef.current = new (window as any).BarcodeDetector({
            formats: supportedFormats || [
              "qr_code",
              "code_128",
              "code_39",
              "ean_13",
              "ean_8",
              "upc_a",
              "upc_e",
            ],
          });
        } catch {
          detectorRef.current = new (window as any).BarcodeDetector({
            formats: ["qr_code", "code_128", "code_39", "ean_13"],
          });
        }
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      setStream(mediaStream);

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        await videoRef.current.play();

        // Check torch support
        const track = mediaStream.getVideoTracks()[0];
        const capabilities: any = track.getCapabilities ? track.getCapabilities() : {};
        if (capabilities?.torch) {
          setTorchSupported(true);
        }

        // Begin detection loop
        startDetectionLoop();
      }
    } catch (err: any) {
      console.error("Camera access failed:", err);
      let msg = "Could not access mobile camera.";
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        msg = "Camera permission was denied. Please allow camera access in browser settings.";
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        msg = "No camera found on this device.";
      } else if (window.location.protocol !== "https:" && window.location.hostname !== "localhost") {
        msg = "Mobile browsers require HTTPS or Chrome flag enabled to open camera over LAN IP.";
      } else if (err.message) {
        msg = err.message;
      }
      setCameraError(msg);
      setIsDetecting(false);
    }
  };

  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    setTorchOn(false);
    setIsDetecting(false);
  };

  const toggleTorch = async () => {
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (track) {
      try {
        const next = !torchOn;
        await (track as any).applyConstraints({
          advanced: [{ torch: next }],
        });
        setTorchOn(next);
      } catch {
        // Torch toggle failed
      }
    }
  };

  const startDetectionLoop = () => {
    const detect = async () => {
      if (!videoRef.current || !detectorRef.current || scanCoolDownRef.current) {
        animationFrameRef.current = requestAnimationFrame(detect);
        return;
      }

      if (videoRef.current.readyState === videoRef.current.HAVE_ENOUGH_DATA) {
        try {
          const barcodes = await detectorRef.current.detect(videoRef.current);
          if (barcodes && barcodes.length > 0) {
            const code = barcodes[0].rawValue?.trim();
            if (code && code.length >= 3) {
              scanCoolDownRef.current = true;
              setLastScannedCode(code);
              onScan(code);

              // Allow next scan after 1.5 seconds
              setTimeout(() => {
                scanCoolDownRef.current = false;
              }, 1500);
            }
          }
        } catch {
          // Detection frame error, continue
        }
      }

      animationFrameRef.current = requestAnimationFrame(detect);
    };

    animationFrameRef.current = requestAnimationFrame(detect);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    setLastScannedCode(clean);
    onScan(clean);
    setManualCode("");
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Top Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80 bg-slate-950/60 text-white">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Camera size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base leading-tight">{title}</h3>
              <p className="text-[11px] text-slate-400">
                {ticketId ? `Ticket #${ticketId}` : "Gate Live Scanner"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={toggleTorch}
                title={torchOn ? "Turn torch off" : "Turn torch on"}
                className={`p-2 rounded-xl transition-all ${
                  torchOn
                    ? "bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/30"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {torchOn ? <Flashlight size={16} /> : <FlashlightOff size={16} />}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Camera Viewfinder Area */}
        <div className="relative flex-1 min-h-[300px] sm:min-h-[360px] bg-black flex items-center justify-center overflow-hidden">
          {cameraError ? (
            <div className="p-6 text-center space-y-3 max-w-xs text-slate-300">
              <div className="w-12 h-12 rounded-2xl bg-rose-950/60 border border-rose-800 text-rose-400 mx-auto flex items-center justify-center">
                <CameraOff size={24} />
              </div>
              <p className="text-xs font-semibold text-rose-300 leading-relaxed">
                {cameraError}
              </p>
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white transition-all shadow-sm"
              >
                <RefreshCw size={14} /> Retry Camera
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />

              {/* Viewfinder Target Reticle */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-8">
                <div className="relative w-64 h-52 sm:w-72 sm:h-56 rounded-2xl border-2 border-amber-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]">
                  {/* Glowing Animated Scan Line */}
                  <div className="absolute left-2 right-2 h-0.5 bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_12px_#fbbf24] animate-bounce" />

                  {/* Corner accents */}
                  <div className="absolute -top-1 -left-1 w-4 h-4 border-t-4 border-l-4 border-amber-400 rounded-tl" />
                  <div className="absolute -top-1 -right-1 w-4 h-4 border-t-4 border-r-4 border-amber-400 rounded-tr" />
                  <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-4 border-l-4 border-amber-400 rounded-bl" />
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-4 border-r-4 border-amber-400 rounded-br" />
                </div>
              </div>

              {/* Instruction banner */}
              <div className="absolute bottom-3 left-4 right-4 text-center pointer-events-none">
                <span className="inline-block bg-slate-950/80 backdrop-blur-md text-amber-300 text-[11px] font-semibold px-3 py-1 rounded-full border border-amber-500/30">
                  Align barcode or QR code inside the yellow box
                </span>
              </div>
            </>
          )}

          {/* Last scanned feedback overlay */}
          {lastScannedCode && (
            <div className="absolute top-3 left-4 right-4 bg-emerald-950/90 border border-emerald-500/50 backdrop-blur-md rounded-2xl p-2.5 text-emerald-200 text-xs font-bold flex items-center justify-between shadow-lg animate-in fade-in slide-in-from-top-2">
              <div className="flex items-center gap-2">
                <CheckCircle size={16} className="text-emerald-400 shrink-0" />
                <span>Scanned:</span>
                <span className="font-mono bg-black/40 px-2 py-0.5 rounded text-white font-bold">
                  {lastScannedCode}
                </span>
              </div>
              <span className="text-[10px] text-emerald-400 font-semibold">Active</span>
            </div>
          )}
        </div>

        {/* Bottom Manual Entry or Confirmation */}
        <div className="p-4 bg-slate-950/90 border-t border-slate-800 space-y-2.5">
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Or enter barcode manually e.g. BLK-3354-0001..."
              className="flex-1 px-3.5 py-2.5 text-xs font-mono font-bold rounded-xl border border-slate-700 bg-slate-900 text-white placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white px-4 py-2.5 rounded-xl font-bold text-xs transition-all shadow-sm shrink-0"
            >
              Submit
            </button>
          </form>

          <p className="text-[10px] text-slate-400 text-center font-medium">
            Mobile camera detects 1D Barcodes (Code 128, EAN) & 2D QR codes automatically.
          </p>
        </div>
      </div>
    </div>
  );
}
