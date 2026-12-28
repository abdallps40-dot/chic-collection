import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { AlertTriangle, Camera, Flashlight, QrCode, RotateCcw } from 'lucide-react';
import { useApp } from '@/contexts/AppContext';
import { Modal } from './Modal';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
];

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  onClose,
  onScan,
  title,
}) => {
  const { t } = useApp();
  const rawId = useId();
  const readerId = `qr-reader-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const handledRef = useRef(false);

  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop race conditions on unmount
    }
    try {
      instance.clear();
    } catch {
      // Ignore clear errors
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setTorchOn(false);
      setTorchSupported(false);
      setManualCode('');
      handledRef.current = false;
      void stopScanner();
      return;
    }

    let cancelled = false;
    handledRef.current = false;
    setErrorMsg(null);
    setStarting(true);

    const start = async () => {
      // Wait a tick so modal DOM container is mounted with non-zero dimensions
      await new Promise((r) => setTimeout(r, 120));
      if (cancelled) return;

      const el = document.getElementById(readerId);
      if (!el) return;

      const scanner = new Html5Qrcode(readerId, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      scannerRef.current = scanner;

      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: (vw, vh) => {
              const size = Math.max(160, Math.min(260, Math.floor(Math.min(vw, vh) * 0.72)));
              return { width: size, height: size };
            },
            aspectRatio: 1,
          },
          (decodedText) => {
            if (handledRef.current || cancelled) return;
            const clean = decodedText.trim();
            if (!clean) return;
            handledRef.current = true;
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(60);
              } catch {
                // Ignore vibration failures
              }
            }
            void stopScanner().finally(() => {
              onScan(clean);
              onClose();
            });
          },
          () => {
            // Frame had no readable code — keep scanning quietly
          }
        );

        if (cancelled) {
          await stopScanner();
          return;
        }

        // Detect torch support if browser/WebView exposes camera capabilities
        try {
          const caps = scanner.getRunningTrackCameraCapabilities();
          setTorchSupported(Boolean(caps?.torchFeature?.()?.isSupported?.()));
        } catch {
          setTorchSupported(false);
        }
      } catch (err) {
        if (cancelled) return;
        const raw = err instanceof Error ? err.message : String(err || '');
        const lower = raw.toLowerCase();
        if (lower.includes('notfound') || lower.includes('no camera') || lower.includes('requested device not found')) {
          setErrorMsg(t.products.scannerNotFound);
        } else {
          setErrorMsg(t.products.scannerPermissionError);
        }
        await stopScanner();
      } finally {
        if (!cancelled) setStarting(false);
      }
    };

    void start();

    return () => {
      cancelled = true;
      void stopScanner();
    };
  }, [isOpen, retryKey, readerId, onScan, onClose, stopScanner, t.products.scannerNotFound, t.products.scannerPermissionError]);

  const toggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner || !torchSupported) return;
    try {
      const next = !torchOn;
      await scanner.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    void stopScanner().finally(() => {
      onScan(clean);
      onClose();
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        void stopScanner();
        onClose();
      }}
      title={title || t.products.scannerTitle}
      size="sm"
    >
      <div className="space-y-4">
        <div className="relative rounded-2xl overflow-hidden bg-[#171717] aspect-square w-full max-w-[300px] mx-auto border border-[#C6A46C]/40">
          <div id={readerId} className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover" />

          {starting && !errorMsg && (
            <div className="absolute inset-0 bg-[#171717]/85 flex flex-col items-center justify-center gap-2 text-[#F6F4F0] text-xs px-4 text-center">
              <Camera className="w-7 h-7 text-[#C6A46C] animate-pulse" />
              <span>{t.products.scannerStarting}</span>
            </div>
          )}

          {errorMsg && (
            <div className="absolute inset-0 bg-[#171717] flex flex-col items-center justify-center gap-3 text-[#F6F4F0] text-xs px-5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-[#D94B4B]/20 text-[#D94B4B] flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <p className="leading-relaxed opacity-90">{errorMsg}</p>
              <button
                type="button"
                onClick={() => setRetryKey((k) => k + 1)}
                className="btn-gold px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.common.retry}
              </button>
            </div>
          )}

          {!starting && !errorMsg && (
            <>
              <div className="pointer-events-none absolute inset-6 border-2 border-[#C6A46C]/60 rounded-xl" />
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`absolute bottom-3 end-3 p-2.5 rounded-full transition cursor-pointer ${
                    torchOn ? 'bg-[#C6A46C] text-[#171717]' : 'bg-black/60 text-white'
                  }`}
                  aria-label={t.products.scannerTorch}
                >
                  <Flashlight className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>

        <p className="text-xs text-center text-[var(--text-secondary)] flex items-center justify-center gap-1.5">
          <QrCode className="w-3.5 h-3.5 text-[#C6A46C] shrink-0" />
          {t.products.scannerHint}
        </p>

        <form onSubmit={handleManualSubmit} className="flex items-center gap-2 pt-1 border-t border-[var(--border-color)]">
          <input
            dir="ltr"
            className="input-luxury py-2 text-xs ltr-nums text-start"
            placeholder={t.products.scannerManualPlaceholder}
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
          />
          <button type="submit" className="btn-primary px-4 py-2 text-xs shrink-0 cursor-pointer">
            {t.products.scannerApply}
          </button>
        </form>
      </div>
    </Modal>
  );
};
