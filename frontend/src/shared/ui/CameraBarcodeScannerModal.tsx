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
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';

export interface CameraScannerFeedback {
  text: string;
  type: 'success' | 'error' | 'warning';
}

export interface CameraBarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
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
    (rawCode: string) => {
      const clean = rawCode.trim();
      if (!clean) return;

      const now = performance.now();
      const prev = lastScanRef.current;

      // Shopee-speed cooldown: 1.3s for identical code (no accidental double-beep), 280ms for a different item
      if (prev.code === clean && now - prev.at < 1300) return;
      if (prev.code !== clean && now - prev.at < 280) return;

      lastScanRef.current = { code: clean, at: now };
      setLastReadCode(clean);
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
      onDetectedRef.current(clean);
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
    setCameraState('initializing');
    setErrorMsg('');
    setLastReadCode('');
    lastScanRef.current = { code: '', at: 0 };

    const init = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setErrorMsg(
          'A câmera precisa de conexão segura (HTTPS) ou um navegador compatível (Chrome no Android ou Safari no iPhone).'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920, min: 640 },
            height: { ideal: 1080, min: 480 },
            frameRate: { ideal: 30 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        trackRef.current = track || null;

        // Apply continuous autofocus & detect torch/zoom capabilities
        if (track && typeof track.getCapabilities === 'function') {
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
            try {
              await track.applyConstraints({
                advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
              });
            } catch {
              // ignore unsupported constraint
            }
          }
        }

        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();

        if (cancelled) return;
        setCameraState('active');

        // Engine 1: Native Hardware BarcodeDetector (Android Chrome -> <20ms latency!)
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

        // Engine 2: Tuned ROI-Cropped ZXing Reader (iOS Safari / Desktop fallback -> ~45ms latency)
        let zxingReader: MultiFormatReader | null = null;
        if (!nativeDetector) {
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.CODE_128,
            BarcodeFormat.CODE_39,
            BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E,
            BarcodeFormat.ITF,
            BarcodeFormat.QR_CODE,
          ]);
          hints.set(DecodeHintType.TRY_HARDER, true);
          zxingReader = new MultiFormatReader();
          zxingReader.setHints(hints);
          if (!canvasRef.current) {
            canvasRef.current = document.createElement('canvas');
          }
        }

        let lastFrameCheck = 0;
        const frameInterval = nativeDetector ? 40 : 65;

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
            if (nativeDetector) {
              const detected = await nativeDetector.detect(vid);
              if (!cancelled && !pausedRef.current && detected && detected.length > 0) {
                const value = detected[0]?.rawValue;
                if (value) {
                  triggerHit(value);
                }
              }
            } else if (zxingReader && canvasRef.current) {
              // Crop ONLY center scanning window (78% width x 44% height) for 5x faster iOS decoding
              const vw = vid.videoWidth;
              const vh = vid.videoHeight;
              const cropW = Math.round(vw * 0.78);
              const cropH = Math.round(vh * 0.44);
              const cropX = Math.round((vw - cropW) / 2);
              const cropY = Math.round((vh - cropH) / 2);

              const targetW = Math.min(720, cropW);
              const targetH = Math.max(120, Math.round((cropH / cropW) * targetW));

              const canvas = canvasRef.current;
              if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(vid, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const luminances = new Uint8ClampedArray(targetW * targetH);
                const data = imgData.data;
                for (let i = 0, j = 0; i < data.length; i += 4, j++) {
                  // Fast luma approximation
                  luminances[j] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
                }
                const source = new RGBLuminanceSource(luminances, targetW, targetH);
                const bitmap = new BinaryBitmap(new HybridBinarizer(source));
                try {
                  const res = zxingReader.decodeWithState(bitmap);
                  const text = res?.getText();
                  if (!cancelled && !pausedRef.current && text) {
                    triggerHit(text);
                  }
                } catch {
                  // No barcode in this frame
                }
              }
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
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Permissão de câmera negada. Libere o acesso à câmera nas configurações do navegador e tente novamente.'
            : 'Não foi possível abrir a câmera traseira neste dispositivo.';
        setErrorMsg(msg);
      }
    };

    init();

    return () => {
      cancelled = true;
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
    const nextZoom = zoomLevel < 1.8 ? Math.min(2, zoomRange.max) : Math.max(1, zoomRange.min);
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
              {zoomLevel > 1.3 ? '2x' : '1x'}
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
