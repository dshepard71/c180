import React, { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, Loader2, RefreshCw, X } from 'lucide-react';
import { compressPhotoToDataUrl } from '../lib/imageCompress';

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
  );
}

interface WebcamCaptureModalProps {
  open: boolean;
  title?: string;
  maxDim?: number;
  quality?: number;
  onCapture: (dataUrl: string) => void;
  onFallbackGallery: () => void;
  onClose: () => void;
}

function WebcamCaptureModal({
  open,
  title = 'Take Photo',
  maxDim = 900,
  quality = 0.78,
  onCapture,
  onFallbackGallery,
  onClose,
}: WebcamCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const stopCurrentStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const startCamera = async () => {
      stopCurrentStream();
      setError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is not available in this browser.');
        return;
      }

      setLoading(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode, width: { ideal: 1600 }, height: { ideal: 1200 } },
            audio: false,
          });
        } catch {
          // Retry with relaxed constraints if exact facingMode/resolution is unsupported
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            const videoInputs = devices.filter((d) => d.kind === 'videoinput');
            setHasMultipleCameras(videoInputs.length > 1);
          }
        } catch {
          // ignore device enumeration errors
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : 'Could not access camera. Check browser permissions.';
          setError(message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCurrentStream();
    };
  }, [open, facingMode]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const natW = video.videoWidth;
    const natH = video.videoHeight;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(16, Math.round(natW * scale));
    const h = Math.max(16, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(video, 0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    onCapture(dataUrl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden text-xs text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div className="font-bold text-sm text-white flex items-center gap-2">
            <Camera className="w-4 h-4 text-amber-400" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
            aria-label="Close camera"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {error ? (
            <div className="p-6 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
              <p className="text-zinc-300 text-xs">{error}</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFallbackGallery();
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold"
              >
                <ImageIcon className="w-4 h-4" />
                Choose from Files instead
              </button>
            </div>
          ) : (
            <div className="relative rounded-xl bg-black overflow-hidden">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-[60vh] rounded-xl bg-black object-contain"
              />
              {loading && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              {hasMultipleCameras && !error && (
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Flip Camera
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 font-semibold"
              >
                Cancel
              </button>
              {!error && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleSnap}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" />
                  Snap Photo
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface PhotoPickerButtonsProps {
  hasPhoto: boolean;
  onPhoto: (dataUrl: string) => void;
  label?: string;
  maxDim?: number;
  quality?: number;
}

/**
 * Compact two-button photo picker (Take Photo + Choose from Gallery) for inline Add forms.
 */
export function PhotoPickerButtons({
  hasPhoto,
  onPhoto,
  label = 'Photo',
  maxDim = 900,
  quality = 0.78,
}: PhotoPickerButtonsProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [webcamOpen, setWebcamOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    try {
      const url = await compressPhotoToDataUrl(file, maxDim, quality);
      onPhoto(url);
    } catch {
      // ignore invalid/unreadable image
    } finally {
      setBusy(false);
    }
  };

  const handleTakePhotoClick = () => {
    if (isMobileDevice()) {
      cameraInputRef.current?.click();
    } else if (typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)) {
      setWebcamOpen(true);
    } else {
      cameraInputRef.current?.click();
    }
  };

  const buttonTone = hasPhoto
    ? 'border-emerald-500/60 text-emerald-400 hover:border-emerald-400'
    : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200';

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={handleTakePhotoClick}
        className={`p-2 rounded-lg bg-zinc-950 border cursor-pointer flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${buttonTone}`}
        title={`Take ${label}`}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => galleryInputRef.current?.click()}
        className={`p-2 rounded-lg bg-zinc-950 border cursor-pointer flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${buttonTone}`}
        title={`Choose ${label} from Gallery`}
      >
        <ImageIcon className="w-4 h-4" />
      </button>

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      <WebcamCaptureModal
        open={webcamOpen}
        title={`Take ${label}`}
        maxDim={maxDim}
        quality={quality}
        onCapture={onPhoto}
        onFallbackGallery={() => galleryInputRef.current?.click()}
        onClose={() => setWebcamOpen(false)}
      />
    </>
  );
}

export interface PhotoPickerTriggerProps {
  onPhoto: (dataUrl: string) => void;
  title?: string;
  className?: string;
  children: React.ReactNode;
  maxDim?: number;
  quality?: number;
}

/**
 * Click-triggered chooser modal (Take Photo / Choose from Gallery) for existing cards and table rows.
 */
export function PhotoPickerTrigger({
  onPhoto,
  title = 'Add Photo',
  className = '',
  children,
  maxDim = 900,
  quality = 0.78,
}: PhotoPickerTriggerProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [webcamOpen, setWebcamOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const url = await compressPhotoToDataUrl(file, maxDim, quality);
      onPhoto(url);
    } catch {
      // ignore invalid/unreadable image
    }
  };

  const handleTakePhoto = () => {
    setMenuOpen(false);
    if (isMobileDevice()) {
      cameraInputRef.current?.click();
    } else if (typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)) {
      setWebcamOpen(true);
    } else {
      cameraInputRef.current?.click();
    }
  };

  const handleChooseGallery = () => {
    setMenuOpen(false);
    galleryInputRef.current?.click();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setMenuOpen(true)}
        className={className}
        title={title}
      >
        {children}
      </button>

      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden text-xs text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
              <span className="font-bold text-sm text-white truncate">{title}</span>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 space-y-2">
              <button
                type="button"
                onClick={handleTakePhoto}
                className="w-full px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>Take Photo</span>
              </button>
              <button
                type="button"
                onClick={handleChooseGallery}
                className="w-full px-4 py-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <ImageIcon className="w-4 h-4 text-zinc-300" />
                <span>Choose from Gallery</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      <WebcamCaptureModal
        open={webcamOpen}
        title={title}
        maxDim={maxDim}
        quality={quality}
        onCapture={onPhoto}
        onFallbackGallery={() => galleryInputRef.current?.click()}
        onClose={() => setWebcamOpen(false)}
      />
    </>
  );
}
