import React, { useEffect, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Zap,
  ZapOff,
  CheckCircle2,
  AlertTriangle,
  CameraOff,
  RefreshCw,
  ListChecks,
  Keyboard,
} from 'lucide-react';
import {
  readBarcodes,
  prepareZXingModule,
  type ReadInputBarcodeFormat,
} from 'zxing-wasm/reader';
import {
  captureLabelAroundBarcode,
  type BarcodeScanCapture,
} from '../lib/labelOcr';

const ZXING_MODULE_OVERRIDES = {
  locateFile: (path: string, prefix: string) =>
    path.endsWith('.wasm') ? '/wasm/zxing_reader.wasm' : prefix + path,
};

// Configure ZXing-C++ WebAssembly binary once using a stable overrides reference
prepareZXingModule({
  overrides: ZXING_MODULE_OVERRIDES,
});

const CHECKSUM_SAFE_FORMATS = new Set([
  'EAN-13',
  'EAN-8',
  'UPC-A',
  'UPC-E',
  'Code128',
  'QRCode',
]);

// Fast in-place anti-glare contrast normalization for glossy/reflective cosmetic bottles
const enhanceAntiGlareInPlace = (imgData: ImageData): void => {
  const data = imgData.data;
  const len = data.length;
  const hist = new Uint32Array(256);
  let sampleCount = 0;

  // Sample every 4th pixel for <1ms histogram build
  for (let i = 0; i < len; i += 16) {
    const luma = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    hist[luma]++;
    sampleCount++;
  }

  if (sampleCount === 0) return;

  // Find 4th and 94th percentile luma to stretch washed-out gray bars under specular glare
  const lowTarget = Math.floor(sampleCount * 0.04);
  const highTarget = Math.floor(sampleCount * 0.94);
  let acc = 0;
  let lo = 0;
  let hi = 255;

  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= lowTarget) {
      lo = b;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= highTarget) {
      hi = b;
      break;
    }
  }

  const range = Math.max(24, hi - lo);
  // Precompute 256-entry LUT with gamma darkening (1.28) to pull gray bars out of glossy reflection
  const lut = new Uint8ClampedArray(256);
  for (let b = 0; b < 256; b++) {
    const norm = Math.max(0, Math.min(1, (b - lo) / range));
    lut[b] = Math.round(Math.pow(norm, 1.28) * 255);
  }

  for (let i = 0; i < len; i += 4) {
    const luma = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    const v = lut[luma];
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
};

// Specialized filter for WHITE barcodes printed on COLORED/DARK glass bottles (e.g., white ink on red/pink/black nail polish):
// min(R,G,B) turns red/pink/blue/black glass near 0 and white ink bars near 255 -> inverting yields crisp black-on-white bars!
const enhanceWhiteOnColorInPlace = (imgData: ImageData): void => {
  const data = imgData.data;
  const len = data.length;
  const hist = new Uint32Array(256);
  let sampleCount = 0;

  for (let i = 0; i < len; i += 16) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const w = r < g ? (r < b ? r : b) : g < b ? g : b;
    hist[w]++;
    sampleCount++;
  }

  if (sampleCount === 0) return;

  const lowTarget = Math.floor(sampleCount * 0.12);
  const highTarget = Math.floor(sampleCount * 0.96);
  let acc = 0;
  let lo = 0;
  let hi = 255;

  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= lowTarget) {
      lo = b;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= highTarget) {
      hi = b;
      break;
    }
  }

  const range = Math.max(20, hi - lo);
  // Inverted LUT: colored glass (low min-channel) -> 255 (white), white barcode ink (high min-channel) -> 0 (black)
  const invLut = new Uint8ClampedArray(256);
  for (let b = 0; b < 256; b++) {
    const norm = Math.max(0, Math.min(1, (b - lo) / range));
    const boosted = Math.pow(norm, 0.85);
    invLut[b] = Math.round((1 - boosted) * 255);
  }

  for (let i = 0; i < len; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const w = r < g ? (r < b ? r : b) : g < b ? g : b;
    const v = invLut[w];
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }
};

export interface CameraScannerFeedback {
  text: string;
  type: 'success' | 'error' | 'warning';
}

export interface CameraBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string, capture?: BarcodeScanCapture | null) => void;
  mode?: 'picking' | 'lookup';
  subtitle?: string;
  progressCurrent?: number;
  progressTotal?: number;
  feedback?: CameraScannerFeedback | null;
  paused?: boolean;
  onSwitchToManual?: () => void;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const TARGET_FORMATS_NATIVE = [
  'ean_13',
  'ean_8',
  'code_128',
  'code_39',
  'upc_a',
  'upc_e',
  'itf',
  'qr_code',
];

const TARGET_FORMATS_ZXING: ReadInputBarcodeFormat[] = [
  'EAN-13',
  'EAN-8',
  'Code128',
  'Code39',
  'UPC-A',
  'UPC-E',
  'ITF',
  'QRCode',
];

export const CameraBarcodeScannerModal: React.FC<CameraBarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onDetected,
  mode = 'picking',
  subtitle,
  progressCurrent,
  progressTotal,
  feedback,
  paused = false,
  onSwitchToManual,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const isBusyRef = useRef(false);
  const onDetectedRef = useRef(onDetected);
  const pausedRef = useRef(paused);

  onDetectedRef.current = onDetected;
  pausedRef.current = paused;

  const [cameraState, setCameraState] = useState<'initializing' | 'active' | 'error'>('initializing');
  const [errorMsg, setErrorMsg] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [flashState, setFlashState] = useState<'idle' | 'hit' | 'error'>('idle');
  const [lastReadCode, setLastReadCode] = useState<string>('');
  const [retryCount, setRetryCount] = useState(0);
  const [showGlareHint, setShowGlareHint] = useState(false);
  const pendingWeakHitRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  // Sync viewfinder flash when parent reports an error/warning feedback
  useEffect(() => {
    if (!feedback) return;
    if (feedback.type === 'error' || feedback.type === 'warning') {
      setFlashState('error');
      const t = setTimeout(() => setFlashState('idle'), 450);
      return () => clearTimeout(t);
    }
  }, [feedback]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    isBusyRef.current = false;
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    trackRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setZoomLevel(1);
  }, []);

  const triggerHit = useCallback(
    (rawCode: string, capture?: BarcodeScanCapture | null) => {
      const clean = rawCode.trim();
      if (!clean) return;

      const now = performance.now();
      const prev = lastScanRef.current;

      // Shopee-speed cooldown: 1.1s for identical code (no accidental double-beep), 200ms for a different item
      if (prev.code === clean && now - prev.at < 1100) return;
      if (prev.code !== clean && now - prev.at < 200) return;

      lastScanRef.current = { code: clean, at: now };
      setLastReadCode(clean);
      setShowGlareHint(false);
      setFlashState('hit');

      // Haptic pulse on Android phones
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(45);
        }
      } catch {
        // ignore
      }

      setTimeout(() => setFlashState('idle'), 320);
      onDetectedRef.current(clean, capture ?? null);
    },
    []
  );

  // Start high-speed dual-engine scanner when open
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    isBusyRef.current = false;
    setCameraState('initializing');
    setErrorMsg('');
    setLastReadCode('');
    setShowGlareHint(false);
    lastScanRef.current = { code: '', at: 0 };
    pendingWeakHitRef.current = { code: '', at: 0 };

    // Show subtle anti-glare tip if user tries scanning a glossy bottle for >4.5s without hit
    const glareHintTimer = window.setTimeout(() => {
      if (!cancelled && !lastScanRef.current.code) {
        setShowGlareHint(true);
      }
    }, 4500);

    // Pre-warm ZXing-C++ WASM once using stable overrides reference (never purges cached module)
    prepareZXingModule({
      overrides: ZXING_MODULE_OVERRIDES,
      fireImmediately: true,
    }).catch(() => {});

    // Auto-recover camera on iOS Safari / PWA after returning from background or app switch
    const handleVisibilityChange = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      const track = trackRef.current;
      if (!track || track.readyState === 'ended') {
        setRetryCount((c) => c + 1);
      } else if (videoRef.current && videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const requestCameraStream = async (): Promise<MediaStream> => {
      const constraintProfiles: MediaStreamConstraints[] = [
        {
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        },
        {
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        {
          audio: false,
          video: { facingMode: 'environment' },
        },
        {
          audio: false,
          video: true,
        },
      ];

      let lastErr: unknown = null;
      for (const constraints of constraintProfiles) {
        try {
          return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err) {
          lastErr = err;
          // Permission denied or hardware missing -> do not keep retrying weaker constraints
          if (
            err instanceof Error &&
            (err.name === 'NotAllowedError' || err.name === 'SecurityError' || err.name === 'NotFoundError')
          ) {
            throw err;
          }
        }
      }
      throw lastErr || new Error('Camera unavailable');
    };

    const init = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setErrorMsg(
          'A câmera precisa de conexão segura (HTTPS) ou um navegador compatível (Chrome no Android ou Safari no iPhone).'
        );
        return;
      }

      try {
        const stream = await requestCameraStream();

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        trackRef.current = track || null;

        // Attach & start video FIRST before optional track capabilities (prevents iOS Safari stall)
        const video = videoRef.current;
        if (!video) return;

        video.muted = true;
        video.playsInline = true;
        video.setAttribute('playsinline', 'true');
        video.setAttribute('muted', 'true');
        video.srcObject = stream;
        await video.play();

        if (cancelled) return;
        setCameraState('active');

        // Apply continuous autofocus & detect torch/zoom capabilities non-blocking after video is live
        if (track && typeof track.getCapabilities === 'function') {
          try {
            const caps = track.getCapabilities() as MediaTrackCapabilities & {
              torch?: boolean;
              zoom?: { min: number; max: number; step?: number };
              focusMode?: string[];
            };

            if (caps.torch) {
              setTorchSupported(true);
            }

            if (caps.zoom && caps.zoom.max > caps.zoom.min) {
              setZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
              setZoomLevel(Math.max(caps.zoom.min, 1));
            }

            if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
              track
                .applyConstraints({
                  advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
                })
                .catch(() => {});
            }
          } catch {
            // ignore unsupported capability inspection
          }
        }

        // Engine 1: Native Hardware BarcodeDetector (Android Chrome -> <15ms latency)
        let nativeDetector: NativeBarcodeDetector | null = null;
        const DetectorCtor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector;

        if (DetectorCtor) {
          try {
            const supported = DetectorCtor.getSupportedFormats
              ? await DetectorCtor.getSupportedFormats()
              : TARGET_FORMATS_NATIVE;
            const usable = TARGET_FORMATS_NATIVE.filter((f) => supported.includes(f));
            if (usable.length > 0) {
              nativeDetector = new DetectorCtor({ formats: usable });
            }
          } catch {
            nativeDetector = null;
          }
        }

        if (!canvasRef.current) {
          canvasRef.current = document.createElement('canvas');
        }

        let lastFrameCheck = 0;
        let frameTick = 0;
        const frameInterval = nativeDetector ? 30 : 35;

        const runWasmPass = async (
          vid: HTMLVideoElement,
          modePass: 'sharp' | 'antiglare' | 'whiteOnColor' | 'wide'
        ) => {
          const canvas = canvasRef.current;
          if (!canvas) return;

          const vw = vid.videoWidth;
          const vh = vid.videoHeight;
          const isTight = modePass === 'antiglare' || modePass === 'whiteOnColor';
          const wRatio = modePass === 'wide' ? 0.94 : isTight ? 0.76 : 0.86;
          const hRatio = modePass === 'wide' ? 0.72 : isTight ? 0.42 : 0.52;
          const maxW = modePass === 'wide' ? 1080 : 1200;

          const cropW = Math.round(vw * wRatio);
          const cropH = Math.round(vh * hRatio);
          const cropX = Math.round((vw - cropW) / 2);
          const cropY = Math.round((vh - cropH) / 2);

          const targetW = Math.min(maxW, cropW);
          const targetH = Math.max(180, Math.round((cropH / cropW) * targetW));

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(vid, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
          const imgData = ctx.getImageData(0, 0, targetW, targetH);

          if (modePass === 'antiglare') {
            enhanceAntiGlareInPlace(imgData);
          } else if (modePass === 'whiteOnColor') {
            enhanceWhiteOnColorInPlace(imgData);
          }

          const results = await readBarcodes(imgData, {
            formats: TARGET_FORMATS_ZXING,
            tryHarder: true,
            tryRotate: true,
            tryInvert: modePass !== 'whiteOnColor',
            tryDownscale: true,
            downscaleFactor: 2,
            minLineCount: isTight ? 1 : 2,
            maxNumberOfSymbols: 1,
            binarizer: modePass === 'wide' ? 'GlobalHistogram' : 'LocalAverage',
            textMode: 'Plain',
          });

          if (!cancelled && !pausedRef.current && results && results.length > 0) {
            const hit = results[0];
            const value = hit?.text?.trim();
            if (!value) return;

            const buildCapture = (): BarcodeScanCapture | null => {
              const pos = hit.position;
              if (pos && pos.topLeft && pos.topRight && pos.bottomRight && pos.bottomLeft) {
                const mapPt = (pt: { x: number; y: number }) => ({
                  x: cropX + (pt.x / targetW) * cropW,
                  y: cropY + (pt.y / targetH) * cropH,
                });
                return captureLabelAroundBarcode(vid, {
                  topLeft: mapPt(pos.topLeft),
                  topRight: mapPt(pos.topRight),
                  bottomRight: mapPt(pos.bottomRight),
                  bottomLeft: mapPt(pos.bottomLeft),
                });
              }
              return captureLabelAroundBarcode(vid);
            };

            // On single-line passes, accept immediately for checksum-protected formats (EAN/UPC/Code128/QR)
            // and require 2 consecutive hits within 600ms for non-checksum linear formats (Code39/ITF)
            if (isTight && !CHECKSUM_SAFE_FORMATS.has(hit.format)) {
              const now = performance.now();
              if (pendingWeakHitRef.current.code === value && now - pendingWeakHitRef.current.at < 600) {
                pendingWeakHitRef.current = { code: '', at: 0 };
                triggerHit(value, buildCapture());
              } else {
                pendingWeakHitRef.current = { code: value, at: now };
              }
              return;
            }

            triggerHit(value, buildCapture());
          }
        };

        const scanLoop = async (ts: number) => {
          if (cancelled) return;
          rafRef.current = requestAnimationFrame(scanLoop);

          if (pausedRef.current || isBusyRef.current) return;
          if (ts - lastFrameCheck < frameInterval) return;
          lastFrameCheck = ts;

          const vid = videoRef.current;
          if (!vid || vid.readyState < 2 || vid.videoWidth === 0 || vid.videoHeight === 0) return;

          isBusyRef.current = true;
          try {
            frameTick = (frameTick + 1) % 4;
            if (nativeDetector) {
              if (frameTick === 2) {
                // Dedicated pass for white barcodes on red/pink/black nail polish bottles
                await runWasmPass(vid, 'whiteOnColor');
              } else if (frameTick === 3) {
                // Anti-glare pass for glossy bottles
                await runWasmPass(vid, 'antiglare');
              } else {
                const detected = await nativeDetector.detect(vid);
                if (!cancelled && !pausedRef.current && detected && detected.length > 0) {
                  const firstHit = detected[0] as {
                    rawValue?: string;
                    cornerPoints?: Array<{ x: number; y: number }>;
                  };
                  const value = firstHit?.rawValue;
                  if (value) {
                    const cp = firstHit.cornerPoints;
                    const corners =
                      cp && cp.length >= 4
                        ? {
                            topLeft: cp[0],
                            topRight: cp[1],
                            bottomRight: cp[2],
                            bottomLeft: cp[3],
                          }
                        : undefined;
                    triggerHit(value, captureLabelAroundBarcode(vid, corners));
                  }
                }
              }
            } else {
              // iOS Safari / iPad / Desktop: 4-pass ZXing-C++ WASM (Sharp -> Anti-Glare -> White-on-Color -> Wide)
              const passMode =
                frameTick === 1
                  ? 'antiglare'
                  : frameTick === 2
                  ? 'whiteOnColor'
                  : frameTick === 3
                  ? 'wide'
                  : 'sharp';
              await runWasmPass(vid, passMode);
            }
          } catch {
            // Frame decode error ignored
          } finally {
            isBusyRef.current = false;
          }
        };

        rafRef.current = requestAnimationFrame(scanLoop);
      } catch (err) {
        if (cancelled) return;
        setCameraState('error');
        const errName = err instanceof Error ? err.name : '';
        const msg =
          errName === 'NotAllowedError' || errName === 'SecurityError'
            ? 'Permissão de câmera negada. Libere o acesso à câmera nas configurações do navegador e tente novamente.'
            : errName === 'NotFoundError'
            ? 'Nenhuma câmera encontrada neste dispositivo.'
            : errName === 'NotReadableError'
            ? 'A câmera está em uso por outro aplicativo. Feche o outro app e tente novamente.'
            : `Não foi possível abrir a câmera neste dispositivo${errName ? ` (${errName})` : ''}.`;
        setErrorMsg(msg);
      }
    };

    init();

    return () => {
      cancelled = true;
      window.clearTimeout(glareHintTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stopCamera();
    };
  }, [isOpen, retryCount, stopCamera, triggerHit]);

  const handleToggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore
    }
  };

  const handleToggleZoom = async () => {
    const track = trackRef.current;
    if (!track || !zoomRange) return;
    let nextZoom = zoomRange.min;
    if (zoomLevel < 1.35 && zoomRange.max >= 1.5) {
      nextZoom = 1.5;
    } else if (zoomLevel < 1.85 && zoomRange.max >= 2) {
      nextZoom = Math.min(2, zoomRange.max);
    } else {
      nextZoom = Math.max(1, zoomRange.min);
    }
    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom } as MediaTrackConstraintSet],
      });
      setZoomLevel(nextZoom);
    } catch {
      // ignore
    }
  };

  if (!isOpen) return null;

  const cornerColor =
    flashState === 'hit' ? '#10B981' : flashState === 'error' ? '#EF4444' : '#FFFFFF';
  const hasProgress =
    mode === 'picking' && typeof progressCurrent === 'number' && typeof progressTotal === 'number' && progressTotal > 0;
  const progressPct = hasProgress ? Math.min(100, Math.round((progressCurrent / progressTotal) * 100)) : 0;

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        height: '100dvh',
        width: '100%',
        zIndex: 9990,
        backgroundColor: '#090D16',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* Live Camera Video Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          opacity: cameraState === 'active' ? 1 : 0,
          transition: 'opacity 0.2s ease',
        }}
      />

      {/* TOP EXECUTIVE HEADER OVERLAY */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          padding: 'calc(14px + env(safe-area-inset-top, 0px)) 16px 18px',
          background: 'linear-gradient(180deg, rgba(9, 13, 22, 0.85) 0%, rgba(9, 13, 22, 0.35) 70%, transparent 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        {/* Close button (returns directly to picking checklist) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar câmera"
          style={{
            width: '40px',
            height: '40px',
            borderRadius: '9999px',
            border: '1px solid rgba(255, 255, 255, 0.22)',
            background: 'rgba(17, 24, 39, 0.62)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <X size={20} strokeWidth={2.2} />
        </button>

        {/* Center Brand Identity: HB Helenbox + Active Context */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <span
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '6px',
                background: '#FFFFFF',
                color: '#111827',
                fontSize: '9.5px',
                fontWeight: 900,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                letterSpacing: '-0.3px',
              }}
            >
              HB
            </span>
            <span
              style={{
                fontSize: '16px',
                fontWeight: 800,
                color: '#FFFFFF',
                letterSpacing: '-0.02em',
              }}
            >
              Helen<span style={{ color: '#EF4444' }}>box</span>
            </span>
          </div>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 500,
              color: 'rgba(255, 255, 255, 0.78)',
              marginTop: '2px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '200px',
            }}
          >
            {subtitle || (mode === 'picking' ? 'Leitor de Bipagem' : 'Consulta Rápida')}
          </span>
        </div>

        {/* Right Controls: Zoom (1x/2x) + Flashlight */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {zoomRange && (
            <button
              type="button"
              onClick={handleToggleZoom}
              aria-label="Alternar zoom"
              style={{
                height: '40px',
                padding: '0 12px',
                borderRadius: '9999px',
                border: zoomLevel > 1.3 ? '1px solid #FFFFFF' : '1px solid rgba(255, 255, 255, 0.22)',
                background: zoomLevel > 1.3 ? '#FFFFFF' : 'rgba(17, 24, 39, 0.62)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: zoomLevel > 1.3 ? '#111827' : '#FFFFFF',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {zoomLevel >= 1.85 ? '2x' : zoomLevel >= 1.35 ? '1.5x' : '1x'}
            </button>
          )}

          {torchSupported ? (
            <button
              type="button"
              onClick={handleToggleTorch}
              aria-label={torchOn ? 'Desligar lanterna' : 'Ligar lanterna'}
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '9999px',
                border: torchOn ? '1px solid #FBBF24' : '1px solid rgba(255, 255, 255, 0.22)',
                background: torchOn ? '#FBBF24' : 'rgba(17, 24, 39, 0.62)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: torchOn ? '#111827' : '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              {torchOn ? <Zap size={18} /> : <ZapOff size={18} />}
            </button>
          ) : (
            <div style={{ width: '40px' }} />
          )}
        </div>
      </div>

      {/* CENTER PRECISION VIEWFINDER */}
      <div
        style={{
          position: 'relative',
          zIndex: 5,
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0 24px',
        }}
      >
        {cameraState === 'error' ? (
          <div
            style={{
              width: '100%',
              maxWidth: '330px',
              padding: '24px 20px',
              borderRadius: '18px',
              background: 'rgba(17, 24, 39, 0.9)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              textAlign: 'center',
              color: '#FFFFFF',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'rgba(239, 68, 68, 0.16)',
                color: '#F87171',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CameraOff size={22} />
            </div>
            <div style={{ fontSize: '15px', fontWeight: 700 }}>Câmera indisponível</div>
            <div style={{ fontSize: '12.5px', color: 'rgba(255, 255, 255, 0.72)', lineHeight: 1.5 }}>
              {errorMsg}
            </div>
            <div style={{ display: 'flex', gap: '10px', width: '100%', marginTop: '6px' }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  flex: 1,
                  height: '42px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  background: 'transparent',
                  color: '#FFFFFF',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => setRetryCount((c) => c + 1)}
                style={{
                  flex: 1,
                  height: '42px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#FFFFFF',
                  color: '#111827',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={14} />
                <span>Tentar</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Precision Scanning Window with translucent dark surrounding vignette */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: '340px',
                height: '204px',
                borderRadius: '20px',
                boxShadow: '0 0 0 9999px rgba(9, 13, 22, 0.56)',
                border:
                  flashState === 'hit'
                    ? '2px solid #10B981'
                    : flashState === 'error'
                    ? '2px solid #EF4444'
                    : '1px solid rgba(255, 255, 255, 0.2)',
                background:
                  flashState === 'hit'
                    ? 'rgba(16, 185, 129, 0.14)'
                    : flashState === 'error'
                    ? 'rgba(239, 68, 68, 0.14)'
                    : 'transparent',
                transition: 'border-color 0.16s ease, background 0.16s ease',
              }}
            >
              {/* 4 Corner Precision Brackets */}
              <span
                style={{
                  position: 'absolute',
                  top: '-2px',
                  left: '-2px',
                  width: '28px',
                  height: '28px',
                  borderTop: `3.5px solid ${cornerColor}`,
                  borderLeft: `3.5px solid ${cornerColor}`,
                  borderTopLeftRadius: '18px',
                  transition: 'border-color 0.15s ease',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  top: '-2px',
                  right: '-2px',
                  width: '28px',
                  height: '28px',
                  borderTop: `3.5px solid ${cornerColor}`,
                  borderRight: `3.5px solid ${cornerColor}`,
                  borderTopRightRadius: '18px',
                  transition: 'border-color 0.15s ease',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  bottom: '-2px',
                  left: '-2px',
                  width: '28px',
                  height: '28px',
                  borderBottom: `3.5px solid ${cornerColor}`,
                  borderLeft: `3.5px solid ${cornerColor}`,
                  borderBottomLeftRadius: '18px',
                  transition: 'border-color 0.15s ease',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  bottom: '-2px',
                  right: '-2px',
                  width: '28px',
                  height: '28px',
                  borderBottom: `3.5px solid ${cornerColor}`,
                  borderRight: `3.5px solid ${cornerColor}`,
                  borderBottomRightRadius: '18px',
                  transition: 'border-color 0.15s ease',
                }}
              />

              {/* Animated Precision Laser Line */}
              {cameraState === 'active' && !paused && (
                <div
                  style={{
                    position: 'absolute',
                    left: '14px',
                    right: '14px',
                    height: '2px',
                    borderRadius: '9999px',
                    background:
                      flashState === 'hit'
                        ? '#10B981'
                        : 'linear-gradient(90deg, transparent 0%, #EF4444 20%, #EF4444 80%, transparent 100%)',
                    boxShadow: flashState === 'hit' ? '0 0 12px #10B981' : '0 0 12px rgba(239, 68, 68, 0.85)',
                    animation: 'hbScanLaser 1.7s ease-in-out infinite',
                  }}
                />
              )}

              {/* Loading spinner inside viewfinder while stream warms up */}
              {cameraState === 'initializing' && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'rgba(255, 255, 255, 0.8)',
                    fontSize: '12.5px',
                    fontWeight: 600,
                  }}
                >
                  Ativando câmera...
                </div>
              )}
            </div>

            {/* Clean Instruction Pill */}
            <div
              style={{
                marginTop: '18px',
                padding: '7px 14px',
                borderRadius: '9999px',
                background: 'rgba(17, 24, 39, 0.68)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                color: 'rgba(255, 255, 255, 0.9)',
                fontSize: '12px',
                fontWeight: 500,
              }}
            >
              {paused
                ? 'Leitura pausada — confirme na tela'
                : showGlareHint
                ? 'Frasco com brilho? Incline levemente o rótulo'
                : 'Aponte para o código de barras ou QR Code'}
            </div>
          </>
        )}
      </div>

      {/* BOTTOM LIVE DOCK PANEL */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          padding: '14px 18px calc(20px + env(safe-area-inset-bottom, 0px))',
          background: 'linear-gradient(0deg, rgba(9, 13, 22, 0.94) 0%, rgba(9, 13, 22, 0.72) 78%, transparent 100%)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        {/* Instant Scan Feedback Toast */}
        {feedback && (
          <div
            style={{
              padding: '11px 14px',
              borderRadius: '14px',
              background:
                feedback.type === 'success'
                  ? 'rgba(16, 185, 129, 0.95)'
                  : feedback.type === 'warning'
                  ? 'rgba(217, 119, 6, 0.95)'
                  : 'rgba(220, 38, 38, 0.95)',
              color: '#FFFFFF',
              fontSize: '12.5px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
            }}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
            ) : (
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            )}
            <span style={{ lineHeight: 1.35 }}>{feedback.text}</span>
          </div>
        )}

        {/* Progress Card (Picking Mode) */}
        {hasProgress && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '14px',
              background: 'rgba(255, 255, 255, 0.1)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.8)' }}>
                Conferência do Pedido
              </span>
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#FFFFFF' }}>
                {progressCurrent} / {progressTotal} itens ({progressPct}%)
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: '6px',
                borderRadius: '9999px',
                background: 'rgba(255, 255, 255, 0.18)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: '100%',
                  borderRadius: '9999px',
                  background: progressPct >= 100 ? '#10B981' : '#FFFFFF',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
            {lastReadCode && (
              <div style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.65)' }}>
                Última leitura: <strong style={{ color: '#FFFFFF' }}>{lastReadCode}</strong>
              </div>
            )}
          </div>
        )}

        {/* Bottom Action Buttons */}
        <div style={{ display: 'flex', gap: '10px' }}>
          {mode === 'picking' ? (
            <button
              type="button"
              onClick={onClose}
              style={{
                flex: 1,
                height: '48px',
                borderRadius: '14px',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                background: 'rgba(255, 255, 255, 0.12)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: '#FFFFFF',
                fontSize: '13.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: 'pointer',
              }}
            >
              <ListChecks size={17} />
              <span>Ver Lista do Pedido</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                if (onSwitchToManual) onSwitchToManual();
              }}
              style={{
                flex: 1,
                height: '48px',
                borderRadius: '14px',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                background: 'rgba(255, 255, 255, 0.12)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
                color: '#FFFFFF',
                fontSize: '13.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: 'pointer',
              }}
            >
              <Keyboard size={17} />
              <span>Digitar Código</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
