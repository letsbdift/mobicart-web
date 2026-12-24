import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, Loader2, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface LightboxState {
  urls: string[];
  index: number;
  title: string;
}

export const PhotoLightboxModal: React.FC<{
  state: LightboxState;
  onClose: () => void;
}> = ({ state, onClose }) => {
  const cleanUrls = useMemo(
    () => Array.from(new Set((state.urls || []).map((u) => (u || '').trim()).filter(Boolean))),
    [state.urls]
  );
  const [idx, setIdx] = useState(() => Math.min(Math.max(0, state.index), Math.max(0, cleanUrls.length - 1)));
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errored, setErrored] = useState(false);

  const activeUrl = cleanUrls[idx] || '';

  useEffect(() => {
    setZoom(1);
    setLoading(Boolean(activeUrl) && !activeUrl.startsWith('data:'));
    setErrored(!activeUrl || activeUrl.startsWith('file://'));
  }, [activeUrl]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
      else if (e.key === 'ArrowRight') setIdx((i) => Math.min(cleanUrls.length - 1, i + 1));
      else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))));
      else if (e.key === '-') setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(2))));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cleanUrls.length, onClose]);

  if (!cleanUrls.length) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black/90 text-white"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={state.title}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between border-b border-white/10 px-4 py-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <p className="text-sm font-bold text-white">{state.title}</p>
          {cleanUrls.length > 1 && (
            <p className="text-[11px] text-slate-400">
              Photo {idx + 1} of {cleanUrls.length}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
          aria-label="Close photo preview"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Center Zoomable Canvas */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-auto p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {cleanUrls.length > 1 && (
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="absolute left-3 z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80 disabled:opacity-30"
            aria-label="Previous photo"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {errored ? (
          <div className="flex max-w-sm flex-col items-center gap-2 rounded-2xl bg-[#171717]/90 p-6 text-center">
            <ImageOff className="h-10 w-10 text-slate-400" />
            <p className="text-xs font-semibold text-slate-200">
              {activeUrl.startsWith('file://')
                ? 'This photo was saved as a local device URI (file://) and cannot be opened in a web browser.'
                : 'Unable to load photograph from storage.'}
            </p>
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            {loading && (
              <div className="absolute inset-0 flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
              </div>
            )}
            <img
              src={activeUrl}
              alt={`${state.title} #${idx + 1}`}
              onLoad={() => {
                setLoading(false);
                setErrored(false);
              }}
              onError={() => {
                setLoading(false);
                setErrored(true);
              }}
              onDoubleClick={() => setZoom((z) => (z > 1.1 ? 1 : 2))}
              style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              className="max-h-[72vh] max-w-[88vw] rounded-lg object-contain transition-transform duration-150 select-none"
            />
          </div>
        )}

        {cleanUrls.length > 1 && (
          <button
            type="button"
            disabled={idx >= cleanUrls.length - 1}
            onClick={() => setIdx((i) => Math.min(cleanUrls.length - 1, i + 1))}
            className="absolute right-3 z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80 disabled:opacity-30"
            aria-label="Next photo"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Bottom Zoom Controls */}
      <div
        className="flex items-center justify-center gap-3 border-t border-white/10 bg-slate-950/90 px-4 py-2.5 text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(2))))}
          className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
          aria-label="Zoom out"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="min-w-[48px] text-center font-bold">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
          className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
          aria-label="Zoom in"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        {zoom !== 1 && (
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 font-semibold hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        )}
      </div>
    </div>
  );
};

export const PhotoGallerySection: React.FC<{
  label: string;
  urls?: string[];
  emptyMessage?: string;
  onOpenLightbox: (state: LightboxState) => void;
  onRemove?: (url: string) => void;
}> = ({ label, urls, emptyMessage = 'No photographs uploaded.', onOpenLightbox, onRemove }) => {
  const cleanUrls = useMemo(
    () => Array.from(new Set((urls || []).map((u) => (u || '').trim()).filter(Boolean))),
    [urls]
  );
  const [failedMap, setFailedMap] = useState<Record<string, boolean>>({});

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-bold text-slate-700">
        {label} ({cleanUrls.length})
      </p>
      {cleanUrls.length === 0 ? (
        emptyMessage ? (
          <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">{emptyMessage}</div>
        ) : null
      ) : (
        <div className="flex flex-wrap gap-2">
          {cleanUrls.map((url, idx) => {
            const isBroken = Boolean(failedMap[url]) || url.startsWith('file://');
            return (
              <div
                key={`${idx}-${url.slice(-24)}`}
                className="group relative h-20 w-20 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
              >
                <button
                  type="button"
                  onClick={() => onOpenLightbox({ urls: cleanUrls, index: idx, title: label })}
                  className="flex h-full w-full items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#171717]"
                  title="Tap to open full-screen preview"
                >
                  {isBroken ? (
                    <div className="flex flex-col items-center justify-center p-1 text-center text-slate-400">
                      <ImageOff className="h-5 w-5" />
                      <span className="mt-0.5 text-[9px] font-semibold">Unavailable</span>
                    </div>
                  ) : (
                    <img
                      src={url}
                      alt={`${label} ${idx + 1}`}
                      onError={() => setFailedMap((m) => ({ ...m, [url]: true }))}
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                  )}
                  <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/55 p-0.5 text-white opacity-0 transition group-hover:opacity-100">
                    <Maximize2 className="h-3 w-3" />
                  </span>
                </button>
                {onRemove && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(url);
                    }}
                    className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white hover:bg-rose-600"
                    aria-label="Remove photo"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
