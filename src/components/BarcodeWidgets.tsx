import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Camera, ImagePlus, PenTool, QrCode, X } from 'lucide-react';

export const CameraCaptureModal: React.FC<{
  title: string;
  onCapture: (blob: Blob) => void | Promise<void>;
  onSelectFiles?: (files: FileList) => void | Promise<void>;
  allowMultipleGallery?: boolean;
  onClose: () => void;
}> = ({ title, onCapture, onSelectFiles, allowMultipleGallery = false, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => setError('Camera access blocked or unavailable. Select a photo from Gallery below.'));

    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const snap = () => {
    const v = videoRef.current;
    if (!v || busy) return;
    setBusy(true);
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 1280;
    canvas.height = v.videoHeight || 720;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    canvas.toBlob(
      async (b) => {
        try {
          if (b) {
            await onCapture(b);
            onClose();
          }
        } finally {
          setBusy(false);
        }
      },
      'image/jpeg',
      0.85
    );
  };

  const handleGallery = async (files: FileList | null) => {
    if (!files?.length || busy) return;
    setBusy(true);
    try {
      if (onSelectFiles) {
        await onSelectFiles(files);
      } else {
        await onCapture(files[0]);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        {error ? (
          <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{error}</p>
        ) : (
          <video ref={videoRef} autoPlay playsInline className="aspect-video w-full rounded-xl bg-black object-cover" />
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-[#134E35] hover:bg-emerald-100">
            <ImagePlus className="h-4 w-4" /> Select from Gallery
            <input
              type="file"
              accept="image/*"
              multiple={allowMultipleGallery}
              className="hidden"
              onChange={(e) => {
                void handleGallery(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border px-3.5 py-2 text-xs font-semibold text-slate-700">
              Cancel
            </button>
            {!error && (
              <button
                type="button"
                disabled={busy}
                onClick={snap}
                className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0e3c29] disabled:opacity-60"
              >
                <Camera className="h-4 w-4" /> {busy ? 'Saving...' : 'Capture Photo'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const BarcodeScannerModal: React.FC<{
  title?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}> = ({ title = 'Scan IMEI Barcode', onDetected, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [manual, setManual] = useState('');
  const [note, setNote] = useState('Align IMEI barcode inside frame or scan with USB scanner');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let rafId = 0;
    const win = window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
    };
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' } })
      .then((s) => {
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
        if (win.BarcodeDetector) {
          const detector = new win.BarcodeDetector({ formats: ['code_128', 'ean_13', 'qr_code'] });
          const tick = async () => {
            if (videoRef.current && videoRef.current.readyState === 4) {
              try {
                const hits = await detector.detect(videoRef.current);
                if (hits[0]?.rawValue) {
                  const clean = hits[0].rawValue.replace(/\D/g, '').slice(0, 15) || hits[0].rawValue;
                  onDetected(clean);
                  onClose();
                  return;
                }
              } catch {
                // ignore frame error
              }
            }
            rafId = requestAnimationFrame(tick);
          };
          rafId = requestAnimationFrame(tick);
        } else {
          setNote('Native browser BarcodeDetector not supported here — use USB scanner or enter IMEI manually below.');
        }
      })
      .catch(() => setNote('Use USB scanner input or type 15-digit IMEI below.'));

    return () => {
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-bold">
            <QrCode className="h-5 w-5 text-[#134E35]" /> {title}
          </h3>
          <button onClick={onClose}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <video ref={videoRef} autoPlay playsInline className="aspect-video w-full rounded-xl bg-slate-900 object-cover" />
        <p className="mt-2 text-xs text-slate-600">{note}</p>
        <div className="mt-3 flex gap-2">
          <input
            autoFocus
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Scan USB barcode or type IMEI..."
            className="flex-1 rounded-xl border px-3 py-2 text-sm"
          />
          <button
            onClick={() => {
              if (manual.trim()) {
                onDetected(manual.trim());
                onClose();
              }
            }}
            className="rounded-xl bg-[#134E35] px-4 py-2 text-sm font-semibold text-white"
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
};

export const DigitalSignatureCanvas: React.FC<{
  value: string;
  onChange: (dataUrl: string) => void;
}> = ({ value, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const centerTimerRef = useRef<number | null>(null);
  const lastSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });

  const cancelCenterTimer = () => {
    if (centerTimerRef.current !== null) {
      window.clearTimeout(centerTimerRef.current);
      centerTimerRef.current = null;
    }
  };

  // Keep canvas bitmap matched to rendered CSS size * devicePixelRatio so cursor aligns 1:1
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width));
      const cssH = Math.max(1, Math.round(rect.height));
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);

      if (lastSizeRef.current.w === targetW && lastSizeRef.current.h === targetH) return;

      // Preserve existing drawing if resizing
      let snapshot: HTMLCanvasElement | null = null;
      if (canvas.width > 0 && canvas.height > 0 && lastSizeRef.current.w > 0) {
        snapshot = document.createElement('canvas');
        snapshot.width = canvas.width;
        snapshot.height = canvas.height;
        snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
      }

      canvas.width = targetW;
      canvas.height = targetH;
      lastSizeRef.current = { w: targetW, h: targetH };

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        if (snapshot) {
          ctx.drawImage(snapshot, 0, 0, targetW, targetH);
        }
        ctx.scale(dpr, dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#0f172a';
      }
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      cancelCenterTimer();
    };
  }, []);

  // Clear canvas if parent resets value (e.g. after saving purchase)
  useEffect(() => {
    if (value) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, [value]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  };

  const centerSignatureAndEmit = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || canvas.width === 0 || canvas.height === 0) return;

    const w = canvas.width;
    const h = canvas.height;
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
      const rowOffset = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (data[rowOffset + x * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      onChange('');
      return;
    }

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;

    const offscreen = document.createElement('canvas');
    offscreen.width = cropW;
    offscreen.height = cropH;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;
    offCtx.drawImage(canvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

    // Clear full canvas and draw signature centered with comfortable padding
    const dpr = window.devicePixelRatio || 1;
    const padX = Math.round(16 * dpr);
    const padY = Math.round(12 * dpr);
    const maxDrawW = Math.max(1, w - padX * 2);
    const maxDrawH = Math.max(1, h - padY * 2);
    const scale = Math.min(1, maxDrawW / cropW, maxDrawH / cropH);
    const drawW = Math.round(cropW * scale);
    const drawH = Math.round(cropH * scale);
    const destX = Math.round((w - drawW) / 2);
    const destY = Math.round((h - drawH) / 2);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(offscreen, 0, 0, cropW, cropH, destX, destY, drawW, drawH);
    ctx.restore();

    onChange(canvas.toDataURL('image/png'));
  };

  const finishStroke = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (canvasRef.current) {
      onChange(canvasRef.current.toDataURL('image/png'));
    }
    cancelCenterTimer();
    centerTimerRef.current = window.setTimeout(() => {
      centerSignatureAndEmit();
    }, 650);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <PenTool className="h-3.5 w-3.5" /> Seller Digital Signature {value ? '✓ Saved' : ''}
        </span>
        <button
          type="button"
          onClick={() => {
            cancelCenterTimer();
            const canvas = canvasRef.current;
            const ctx = canvas?.getContext('2d');
            if (ctx && canvas) {
              ctx.save();
              ctx.setTransform(1, 0, 0, 1, 0, 0);
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.restore();
            }
            onChange('');
          }}
          className="text-xs font-semibold text-rose-600 hover:underline"
        >
          Clear
        </button>
      </div>
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          cancelCenterTimer();
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          const ctx = canvasRef.current?.getContext('2d');
          const { x, y } = getPos(e);
          if (ctx) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 0.01, y + 0.01); // ensures single tap dots render cleanly
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = '#0f172a';
            ctx.stroke();
          }
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = canvasRef.current?.getContext('2d');
          const { x, y } = getPos(e);
          if (ctx) {
            ctx.lineTo(x, y);
            ctx.stroke();
          }
        }}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        style={{ height: 140 }}
        className="w-full cursor-crosshair touch-none rounded-xl border border-dashed border-slate-300 bg-slate-50"
      />
    </div>
  );
};

export const BarcodeSvg: React.FC<{
  value: string;
  format?: 'CODE128' | 'EAN13';
  width?: number;
  height?: number;
  fontSize?: number;
  displayValue?: boolean;
}> = ({ value, format = 'CODE128', width = 1.5, height = 42, fontSize = 11, displayValue = true }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: format === 'EAN13' && value.length === 13 ? 'EAN13' : 'CODE128',
        width,
        height,
        displayValue,
        fontSize,
        margin: 1
      });
    } catch {
      // ignore invalid EAN13 checksum
    }
  }, [value, format, width, height, fontSize, displayValue]);

  return <svg ref={svgRef} className="max-w-full" />;
};
