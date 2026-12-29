"use client";

/* eslint-disable @next/next/no-img-element */

import {
  ChevronLeft,
  ChevronRight,
  Expand,
  Pause,
  Play,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  SHOWROOM_STAGES,
  type GalleryDetailShot,
  type Motorcycle360ColorSequence,
  type ShowroomStageId,
  type ShowroomV5Model,
  type VerifiedHotspot,
} from "@/data/catalog/showroom-v5";
import { cn } from "@/lib/utils";

/** Module-level decoded image cache so returning to any color/angle is 0 ms instant. */
const decodedFrameCache = new Map<string, HTMLImageElement>();
const pendingFramePromises = new Map<string, Promise<HTMLImageElement>>();
/** Sequence-level vertical alpha bounds [topFrac, bottomFrac] so tires always anchor firmly on the showroom floor. */
const sequenceVerticalBoundsCache = new Map<
  string,
  { topFrac: number; bottomFrac: number }
>();

function measureAlphaVerticalBounds(
  sequenceKey: string,
  referenceImg: HTMLImageElement,
): { topFrac: number; bottomFrac: number } {
  const cached = sequenceVerticalBoundsCache.get(sequenceKey);
  if (cached) return cached;

  const fallback = { topFrac: 0.06, bottomFrac: 0.94 };
  if (typeof document === "undefined") return fallback;

  try {
    const sampleW = 128;
    const sampleH = 128;
    const probe = document.createElement("canvas");
    probe.width = sampleW;
    probe.height = sampleH;
    const pCtx = probe.getContext("2d");
    if (!pCtx) return fallback;

    pCtx.drawImage(referenceImg, 0, 0, sampleW, sampleH);
    const data = pCtx.getImageData(0, 0, sampleW, sampleH).data;

    let minY = sampleH;
    let maxY = 0;
    for (let y = 0; y < sampleH; y += 1) {
      for (let x = 0; x < sampleW; x += 1) {
        const alpha = data[(y * sampleW + x) * 4 + 3];
        if (alpha > 18) {
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxY > minY + 12) {
      const bounds = {
        topFrac: Math.max(0, (minY - 1) / sampleH),
        bottomFrac: Math.min(1, (maxY + 1) / sampleH),
      };
      sequenceVerticalBoundsCache.set(sequenceKey, bounds);
      return bounds;
    }
  } catch {
    // Fallback cleanly if canvas read is unavailable
  }

  sequenceVerticalBoundsCache.set(sequenceKey, fallback);
  return fallback;
}

function loadDecodedImage(src: string): Promise<HTMLImageElement> {
  const cached = decodedFrameCache.get(src);
  if (cached) return Promise.resolve(cached);

  const existing = pendingFramePromises.get(src);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      decodedFrameCache.set(src, img);
      pendingFramePromises.delete(src);
      resolve(img);
    };
    img.onerror = (err) => {
      pendingFramePromises.delete(src);
      reject(err);
    };
    img.src = src;
  });

  pendingFramePromises.set(src, promise);
  return promise;
}

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

function wrapIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return ((index % total) + total) % total;
}

function drawGroundedMotorcycleFrame(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  options: {
    sequenceKey: string;
    referenceImg: HTMLImageElement;
    drawContactShadow: boolean;
    darkStage: boolean;
  },
) {
  const rect = canvas.getBoundingClientRect();
  const cssWidth = Math.max(320, Math.round(rect.width || 880));
  const cssHeight = Math.max(240, Math.round(rect.height || 430));
  const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const targetWidth = Math.round(cssWidth * dpr);
  const targetHeight = Math.round(cssHeight * dpr);

  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const natW = Math.max(1, img.naturalWidth || img.width || 1200);
  const natH = Math.max(1, img.naturalHeight || img.height || 900);
  const bounds = measureAlphaVerticalBounds(
    options.sequenceKey,
    options.referenceImg,
  );
  const visibleHeightRatio = Math.max(0.45, bounds.bottomFrac - bounds.topFrac);

  // Preserve 100% original aspect ratio while normalizing visible motorcycle height & floor contact line!
  const padX = cssWidth * 0.04;
  const floorY = cssHeight * 0.94;
  const maxVisibleBikeH = cssHeight * 0.85;
  const availW = cssWidth - padX * 2;
  const scale = Math.min(
    availW / natW,
    maxVisibleBikeH / (natH * visibleHeightRatio),
  );

  const drawW = natW * scale;
  const drawH = natH * scale;
  const drawX = (cssWidth - drawW) / 2;
  // Plant the exact tire bottom (`bounds.bottomFrac * drawH`) right onto `floorY`!
  const drawY = floorY - drawH * bounds.bottomFrac;

  // Grounded contact shadow directly underneath the planted tires
  if (options.drawContactShadow) {
    const shadowCx = cssWidth / 2;
    const shadowCy = floorY - 2;
    const radiusX = Math.max(90, drawW * 0.36);
    const radiusY = Math.max(13, cssHeight * 0.042);

    ctx.save();
    ctx.translate(shadowCx, shadowCy);
    ctx.scale(1, radiusY / radiusX);
    const grad = ctx.createRadialGradient(0, 0, radiusX * 0.08, 0, 0, radiusX);
    if (options.darkStage) {
      grad.addColorStop(0, "rgba(2, 5, 12, 0.9)");
      grad.addColorStop(0.58, "rgba(2, 5, 12, 0.45)");
      grad.addColorStop(1, "rgba(2, 5, 12, 0)");
    } else {
      grad.addColorStop(0, "rgba(12, 24, 46, 0.5)");
      grad.addColorStop(0.58, "rgba(12, 24, 46, 0.2)");
      grad.addColorStop(1, "rgba(12, 24, 46, 0)");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, radiusX, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
  ctx.restore();
}

type Motorcycle360ViewerProps = {
  model: ShowroomV5Model;
  defaultStageId?: ShowroomStageId;
  className?: string;
};

export function Motorcycle360Viewer({
  model,
  defaultStageId = "pavilion-light",
  className,
}: Motorcycle360ViewerProps) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [stageId, setStageId] = useState<ShowroomStageId>(defaultStageId);
  const [selectedColorBySlug, setSelectedColorBySlug] = useState<Record<string, string>>({});
  /** Normalized angle ratio [0, 1) preserved smoothly when switching colors on the same model. */
  const [angleRatioBySlug, setAngleRatioBySlug] = useState<Record<string, number>>({});
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [expandedOpen, setExpandedOpen] = useState(false);

  const activeStage =
    SHOWROOM_STAGES.find((stage) => stage.id === stageId) ?? SHOWROOM_STAGES[0];
  const has360 = model.sequences360.length > 0;

  const selectedColorId = selectedColorBySlug[model.slug];
  const activeSequence: Motorcycle360ColorSequence | null = has360
    ? (model.sequences360.find((seq) => seq.id === selectedColorId) ??
      model.sequences360[0] ??
      null)
    : null;

  const activeHotspot: VerifiedHotspot | null =
    model.hotspots.find((h) => h.id === activeHotspotId) ?? null;

  const initialFrameForSequence = activeSequence
    ? angleRatioBySlug[model.slug] !== undefined
      ? wrapIndex(
          Math.round(angleRatioBySlug[model.slug] * activeSequence.frameCount),
          activeSequence.frameCount,
        )
      : activeSequence.initialFrameIndex
    : 0;

  const handleFrameChange = useCallback(
    (frameIdx: number, totalFrames: number) => {
      if (totalFrames <= 0) return;
      setAngleRatioBySlug((prev) => ({
        ...prev,
        [model.slug]: frameIdx / totalFrames,
      }));
    },
    [model.slug],
  );

  const handleColorSelect = (colorId: string) => {
    setActiveHotspotId(null);
    setSelectedColorBySlug((prev) => ({
      ...prev,
      [model.slug]: colorId,
    }));
  };

  return (
    <>
      <div
        className={cn("v5-viewer-plinth", className)}
        data-polarity={activeStage.polarity}
      >
        {/* V4 Cinematic Showroom Environments */}
        <div aria-hidden="true" className="v5-viewer-backdrop">
          {SHOWROOM_STAGES.map((stage) => (
            <img
              alt=""
              className={cn(stage.id === activeStage.id && "is-active")}
              decoding="async"
              height={756}
              key={stage.id}
              loading="lazy"
              sizes="(max-width: 1080px) 100vw, 64vw"
              src={stage.src1080}
              srcSet={`${stage.src640} 640w, ${stage.src1080} 1080w, ${stage.src1600} 1600w`}
              width={1344}
            />
          ))}
        </div>

        {/* Top Stage Bar: Environment Switcher + Zoom Trigger */}
        <div className="v5-viewer-toolbar">
          <div
            aria-label="Ambiente de exhibición del showroom"
            className="v5-segmented-bar"
            role="radiogroup"
          >
            {SHOWROOM_STAGES.map((stage) => {
              const selected = stage.id === activeStage.id;
              return (
                <button
                  aria-checked={selected}
                  className={cn("v5-seg-btn", selected && "is-active")}
                  key={stage.id}
                  onClick={() => setStageId(stage.id)}
                  role="radio"
                  type="button"
                >
                  {stage.label}
                </button>
              );
            })}
          </div>

          <button
            aria-label={`Abrir vista ampliada de ${model.name}`}
            className="v5-segmented-bar v5-seg-btn font-bold"
            onClick={() => setExpandedOpen(true)}
            type="button"
          >
            <Expand aria-hidden="true" className="h-4 w-4" />
            <span>Vista ampliada</span>
          </button>
        </div>

        {/* Main 360° Canvas Stage or Honest Static Grounded Fallback */}
        {activeSequence ? (
          <Sequence360CanvasStage
            activeHotspot={activeHotspot}
            darkStage={activeStage.polarity === "dark"}
            hotspots={model.hotspots}
            initialFrame={initialFrameForSequence}
            key={`${model.slug}:${activeSequence.id}`}
            modelName={model.name}
            onFrameChange={handleFrameChange}
            onOpenExpanded={() => setExpandedOpen(true)}
            onToggleHotspot={(id) =>
              setActiveHotspotId((curr) => (curr === id ? null : id))
            }
            reducedMotion={reducedMotion}
            sequence={activeSequence}
          />
        ) : (
          <StaticGroundedFallbackStage
            cutoutHeight={model.cutoutHeight}
            cutoutSrc={model.cutoutFullSrc}
            cutoutWidth={model.cutoutWidth}
            darkStage={activeStage.polarity === "dark"}
            key={`${model.slug}:static`}
            modelName={model.name}
            onOpenExpanded={() => setExpandedOpen(true)}
          />
        )}

        {/* Color Variant Bar + Provenance Caption */}
        {model.sequences360.length > 0 ? (
          <div className="v5-viewer-footer">
            <div
              aria-label={`Colores disponibles para ${model.name}`}
              className="flex flex-wrap items-center gap-2"
              role="radiogroup"
            >
              {model.sequences360.map((seq) => {
                const isSelected = seq.id === activeSequence?.id;
                const chipBg = seq.swatchSecondaryHex
                  ? `linear-gradient(135deg, ${seq.swatchHex} 0%, ${seq.swatchHex} 58%, ${seq.swatchSecondaryHex} 58%, ${seq.swatchSecondaryHex} 100%)`
                  : seq.swatchHex;
                return (
                  <button
                    aria-checked={isSelected}
                    className={cn(
                      "v5-color-swatch-btn",
                      isSelected && "is-active",
                    )}
                    key={seq.id}
                    onClick={() => handleColorSelect(seq.id)}
                    role="radio"
                    type="button"
                  >
                    <span
                      aria-hidden="true"
                      className="v5-swatch-chip"
                      style={{ background: chipBg }}
                    />
                    <span>{seq.name}</span>
                  </button>
                );
              })}
            </div>

            <span className="text-xs opacity-80">
              {activeSequence?.sourceLabel}
            </span>
          </div>
        ) : (
          <div className="v5-viewer-footer">
            <span className="text-xs font-semibold">
              Fotografía oficial de estudio verificada · Sin secuencia 360° publicada
            </span>
            <button
              className="text-xs font-bold underline underline-offset-4"
              onClick={() => setExpandedOpen(true)}
              type="button"
            >
              Ampliar fotografía HD
            </button>
          </div>
        )}
      </div>

      {expandedOpen ? (
        <ExpandedViewerDialog
          activeSequence={activeSequence}
          galleryShots={model.galleryShots}
          initialFrame={initialFrameForSequence}
          model={model}
          onClose={() => setExpandedOpen(false)}
        />
      ) : null}
    </>
  );
}

/* ==========================================================================
   360° CANVAS STAGE SUBCOMPONENT (Keyed by model + color for clean state)
   ========================================================================== */

function Sequence360CanvasStage({
  modelName,
  sequence,
  initialFrame,
  darkStage,
  reducedMotion,
  hotspots,
  activeHotspot,
  onToggleHotspot,
  onFrameChange,
  onOpenExpanded,
}: {
  modelName: string;
  sequence: Motorcycle360ColorSequence;
  initialFrame: number;
  darkStage: boolean;
  reducedMotion: boolean;
  hotspots: VerifiedHotspot[];
  activeHotspot: VerifiedHotspot | null;
  onToggleHotspot: (id: string | null) => void;
  onFrameChange: (frameIdx: number, total: number) => void;
  onOpenExpanded: () => void;
}) {
  const total = sequence.frameCount;
  const safeInitial = wrapIndex(initialFrame, total);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [frameIndex, setFrameIndex] = useState<number>(safeInitial);
  const [loadedCount, setLoadedCount] = useState<number>(() =>
    sequence.frames.reduce(
      (acc, src) => (decodedFrameCache.has(src) ? acc + 1 : acc),
      0,
    ),
  );
  const [isDragging, setIsDragging] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);
  const [inViewport, setInViewport] = useState(true);
  const [pageHidden, setPageHidden] = useState(false);

  const frameIndexRef = useRef(frameIndex);
  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startFrame: number;
  } | null>(null);
  const rafPaintIdRef = useRef<number | null>(null);

  const requestCanvasPaint = useCallback(
    (targetIdx: number) => {
      if (rafPaintIdRef.current !== null) {
        cancelAnimationFrame(rafPaintIdRef.current);
      }
      rafPaintIdRef.current = requestAnimationFrame(() => {
        rafPaintIdRef.current = null;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const desiredSrc = sequence.frames[targetIdx];
        const refImg = decodedFrameCache.get(sequence.frames[safeInitial]);
        const img = decodedFrameCache.get(desiredSrc) ?? refImg;
        if (!img) return;

        drawGroundedMotorcycleFrame(canvas, img, {
          sequenceKey: sequence.frames[safeInitial],
          referenceImg: refImg ?? img,
          drawContactShadow: sequence.drawContactShadow,
          darkStage,
        });
      });
    },
    [darkStage, safeInitial, sequence.drawContactShadow, sequence.frames],
  );

  const commitFrame = useCallback(
    (nextIdx: number) => {
      const wrapped = wrapIndex(nextIdx, total);
      frameIndexRef.current = wrapped;
      setFrameIndex(wrapped);
      onFrameChange(wrapped, total);
      requestCanvasPaint(wrapped);
    },
    [onFrameChange, requestCanvasPaint, total],
  );

  // Progressive preloading: 1) initial stance frame immediately, 2) cardinal angles, 3) full ring
  useEffect(() => {
    let cancelled = false;

    const orderedIndices: number[] = [safeInitial];
    const quarter = Math.max(1, Math.floor(total / 4));
    for (const step of [quarter, quarter * 2, quarter * 3]) {
      const idx = wrapIndex(safeInitial + step, total);
      if (!orderedIndices.includes(idx)) orderedIndices.push(idx);
    }
    for (let i = 0; i < total; i += 1) {
      const idx = wrapIndex(safeInitial + i, total);
      if (!orderedIndices.includes(idx)) orderedIndices.push(idx);
    }

    async function preloadRing() {
      // Load initial hero frame first for instant flicker-free display
      try {
        await loadDecodedImage(sequence.frames[safeInitial]);
        if (!cancelled) {
          setLoadedCount(
            sequence.frames.reduce(
              (acc, src) => (decodedFrameCache.has(src) ? acc + 1 : acc),
              0,
            ),
          );
          requestCanvasPaint(frameIndexRef.current);
        }
      } catch {
        // Ignore transient network abort
      }

      const rest = orderedIndices.slice(1);
      const batchSize = 4;
      for (let b = 0; b < rest.length; b += batchSize) {
        if (cancelled) return;
        const slice = rest.slice(b, b + batchSize);
        await Promise.allSettled(
          slice.map((idx) => loadDecodedImage(sequence.frames[idx])),
        );
        if (!cancelled) {
          setLoadedCount(
            sequence.frames.reduce(
              (acc, src) => (decodedFrameCache.has(src) ? acc + 1 : acc),
              0,
            ),
          );
          requestCanvasPaint(frameIndexRef.current);
        }
      }
    }

    void preloadRing();

    return () => {
      cancelled = true;
      if (rafPaintIdRef.current !== null) {
        cancelAnimationFrame(rafPaintIdRef.current);
      }
    };
  }, [requestCanvasPaint, safeInitial, sequence.frames, total]);

  // Repaint on dark/light stage switch or container resize
  useEffect(() => {
    requestCanvasPaint(frameIndexRef.current);
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      requestCanvasPaint(frameIndexRef.current);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [darkStage, requestCanvasPaint]);

  // Viewport & tab visibility observers to pause optional auto-spin off-screen
  useEffect(() => {
    const el = stageRef.current;
    const onVis = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);

    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        ([entry]) => {
          if (entry) setInViewport(entry.isIntersecting);
        },
        { threshold: 0.15 },
      );
      io.observe(el);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, []);

  // Optional smooth auto-rotation driven by requestAnimationFrame (pauses immediately on interaction)
  useEffect(() => {
    if (
      !autoSpin ||
      reducedMotion ||
      !inViewport ||
      pageHidden ||
      loadedCount < total
    ) {
      return;
    }

    const intervalMs = total >= 16 ? 210 : 380;
    let rafId = 0;
    let lastStepTime = performance.now();

    const loop = (now: number) => {
      if (now - lastStepTime >= intervalMs) {
        lastStepTime = now;
        commitFrame(frameIndexRef.current + sequence.dragSense);
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    autoSpin,
    commitFrame,
    inViewport,
    loadedCount,
    pageHidden,
    reducedMotion,
    sequence.dragSense,
    total,
  ]);

  const stopAutoSpin = () => {
    if (autoSpin) setAutoSpin(false);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    stopAutoSpin();
    onToggleHotspot(null);

    event.currentTarget.setPointerCapture(event.pointerId);
    dragStartRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startFrame: frameIndexRef.current,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const width = Math.max(260, event.currentTarget.clientWidth);
    // One full horizontal drag across ~72% of stage width completes a full 360° revolution
    const pixelsPerFrame = Math.max(14, (width * 0.72) / total);
    const deltaX = event.clientX - drag.startX;
    const rawSteps = Math.round(deltaX / pixelsPerFrame);
    const targetFrame = drag.startFrame + rawSteps * sequence.dragSense;

    if (wrapIndex(targetFrame, total) !== frameIndexRef.current) {
      commitFrame(targetFrame);
    }
  };

  const finishPointerDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStartRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      stopAutoSpin();
      onToggleHotspot(null);
      commitFrame(frameIndexRef.current - sequence.dragSense);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      stopAutoSpin();
      onToggleHotspot(null);
      commitFrame(frameIndexRef.current + sequence.dragSense);
    } else if (event.key === "Home") {
      event.preventDefault();
      stopAutoSpin();
      commitFrame(sequence.initialFrameIndex);
    } else if (event.key === "End") {
      event.preventDefault();
      stopAutoSpin();
      commitFrame(sequence.initialFrameIndex + Math.floor(total / 2));
    }
  };

  const angleDegrees = Math.round((frameIndex / total) * 360);
  const showHotspots =
    hotspots.length > 0 &&
    frameIndex === sequence.initialFrameIndex &&
    !autoSpin &&
    !isDragging;
  const isPreloading = loadedCount < total;

  return (
    <div className="relative flex flex-1 flex-col justify-between">
      <div
        aria-label={`Visor 360 grados de ${modelName} en color ${sequence.name}. Usa las flechas izquierda y derecha o arrastra horizontalmente para girar.`}
        aria-valuemax={total}
        aria-valuemin={1}
        aria-valuenow={frameIndex + 1}
        aria-valuetext={`Ángulo ${frameIndex + 1} de ${total} (${angleDegrees} grados)`}
        className="v5-canvas-interactive"
        data-dragging={isDragging ? "true" : "false"}
        data-has-360="true"
        onKeyDown={handleKeyDown}
        onPointerCancel={finishPointerDrag}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerDrag}
        ref={stageRef}
        role="slider"
        tabIndex={0}
      >
        <canvas
          aria-hidden="true"
          className="v5-stage-canvas"
          ref={canvasRef}
        />

        {/* Progressive Preload Status Indicator (Zero Flicker) */}
        {isPreloading ? (
          <div
            aria-live="polite"
            className="pointer-events-none absolute left-4 top-3 z-10 inline-flex items-center gap-2 border border-current/20 bg-slate-950/75 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm"
          >
            <RotateCw aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-orange-400" />
            <span>
              Cargando 360° ({loadedCount}/{total})…
            </span>
          </div>
        ) : null}

        {/* Verified Mechanical Hotspots on Initial Stance */}
        {showHotspots
          ? hotspots.map((spot, idx) => (
              <button
                aria-expanded={activeHotspot?.id === spot.id}
                aria-label={`Inspeccionar componente: ${spot.title}`}
                className="v5-hotspot-pin"
                key={spot.id}
                onClick={(e) => {
                  e.stopPropagation();
                  stopAutoSpin();
                  onToggleHotspot(spot.id);
                }}
                style={{
                  left: `${spot.xPercent}%`,
                  top: `${spot.yPercent}%`,
                }}
                type="button"
              >
                <span aria-hidden="true" className="v5-hotspot-dot">
                  {idx + 1}
                </span>
              </button>
            ))
          : null}

        {/* Hotspot Technical Popover */}
        {activeHotspot && showHotspots ? (
          <div
            className=" absolute bottom-3 right-3 z-20 w-[min(330px,calc(100%-24px))] border border-slate-700/60 bg-slate-950/92 p-3.5 text-white shadow-2xl backdrop-blur-md"
            role="region"
          >
            <div className="flex items-start justify-between gap-2">
              <strong className="text-sm font-bold text-white">
                {activeHotspot.title}
              </strong>
              <button
                aria-label="Cerrar detalle de componente"
                className="grid h-7 w-7 shrink-0 place-items-center text-slate-300 hover:text-white"
                onClick={() => onToggleHotspot(null)}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
            <img
              alt={activeHotspot.title}
              className="mt-2.5 aspect-[4/3] w-full object-cover"
              height={240}
              loading="lazy"
              src={activeHotspot.detailImage}
              width={320}
            />
            <p className="mt-2 text-xs leading-5 text-slate-300">
              {activeHotspot.description}
            </p>
            <button
              className="mt-2 text-xs font-bold text-orange-400 underline underline-offset-4 hover:text-orange-300"
              onClick={onOpenExpanded}
              type="button"
            >
              Ver en vista ampliada
            </button>
          </div>
        ) : null}
      </div>

      {/* Bottom Interactive 360° Control Strip (Drag hint + Keyboard/Click step buttons + Auto-spin) */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-3.5 pb-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-90">
          <RotateCw aria-hidden="true" className="h-3.5 w-3.5 text-[#ff6e1a]" />
          <span>
            Arrastra para girar 360° · Ángulo {frameIndex + 1}/{total}
          </span>
        </div>

        <div className="v5-segmented-bar">
          <button
            aria-label="Ángulo anterior"
            className="v5-seg-btn"
            onClick={() => {
              stopAutoSpin();
              onToggleHotspot(null);
              commitFrame(frameIndexRef.current - sequence.dragSense);
            }}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </button>

          {!reducedMotion ? (
            <button
              aria-label={
                autoSpin ? "Pausar giro automático 360 grados" : "Iniciar giro suave 360 grados"
              }
              aria-pressed={autoSpin}
              className={cn("v5-seg-btn", autoSpin && "is-active")}
              onClick={() => {
                onToggleHotspot(null);
                setAutoSpin((v) => !v);
              }}
              type="button"
            >
              {autoSpin ? (
                <>
                  <Pause aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Giro suave</span>
                </>
              )}
            </button>
          ) : null}

          <button
            aria-label="Siguiente ángulo"
            className="v5-seg-btn"
            onClick={() => {
              stopAutoSpin();
              onToggleHotspot(null);
              commitFrame(frameIndexRef.current + sequence.dragSense);
            }}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   HONEST STATIC GROUNDED STAGE (Single-photo models: zero fake 360° warp)
   ========================================================================== */

function StaticGroundedFallbackStage({
  modelName,
  cutoutSrc,
  cutoutWidth,
  cutoutHeight,
  darkStage,
  onOpenExpanded,
}: {
  modelName: string;
  cutoutSrc: string;
  cutoutWidth: number;
  cutoutHeight: number;
  darkStage: boolean;
  onOpenExpanded: () => void;
}) {
  return (
    <div className="v5-canvas-interactive px-6 py-4" data-has-360="false">
      <div className="relative flex w-full max-w-[760px] flex-col items-center justify-end">
        <img
          alt={`${modelName} en estudio de exhibición`}
          className="relative z-10 max-h-[370px] w-auto max-w-full object-contain"
          height={cutoutHeight}
          onClick={onOpenExpanded}
          src={cutoutSrc}
          width={cutoutWidth}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none -mt-3 h-7 w-[78%] rounded-[100%]"
          style={{
            background: darkStage
              ? "radial-gradient(ellipse at center, rgba(2,5,12,0.88) 0%, rgba(2,5,12,0.42) 55%, rgba(2,5,12,0) 100%)"
              : "radial-gradient(ellipse at center, rgba(12,24,46,0.45) 0%, rgba(12,24,46,0.16) 55%, rgba(12,24,46,0) 100%)",
          }}
        />
      </div>
    </div>
  );
}

/* ==========================================================================
   EXPANDED HIGH-RESOLUTION MODAL DIALOG (360° + Detail Shots + 2x Zoom)
   ========================================================================== */

function ExpandedViewerDialog({
  model,
  activeSequence,
  initialFrame,
  galleryShots,
  onClose,
}: {
  model: ShowroomV5Model;
  activeSequence: Motorcycle360ColorSequence | null;
  initialFrame: number;
  galleryShots: GalleryDetailShot[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [zoom2x, setZoom2x] = useState(false);
  const [selectedShotId, setSelectedShotId] = useState<string>(
    activeSequence ? "__360__" : (galleryShots[0]?.id ?? "__static__"),
  );
  const [modalFrame, setModalFrame] = useState(() =>
    activeSequence ? wrapIndex(initialFrame, activeSequence.frameCount) : 0,
  );
  const dragRef = useRef<{ pointerId: number; startX: number; startFrame: number } | null>(
    null,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  const currentShot = galleryShots.find((s) => s.id === selectedShotId) ?? null;
  const activeImgSrc =
    selectedShotId === "__360__" && activeSequence
      ? activeSequence.frames[modalFrame]
      : currentShot
        ? currentShot.src
        : model.cutoutFullSrc;

  return (
    <dialog
      aria-label={`Vista ampliada de ${model.name}`}
      className="v5-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <div className="flex max-h-[calc(100dvh-26px)] flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 px-5 py-3.5">
          <div>
            <h3 className="text-lg font-extrabold text-white" translate="no">
              {model.name}
            </h3>
            <p className="text-xs text-slate-300">
              {selectedShotId === "__360__" && activeSequence
                ? `${activeSequence.name} · Ángulo ${modalFrame + 1}/${activeSequence.frameCount} (arrastra para girar)`
                : (currentShot?.label ?? "Fotografía oficial en alta resolución")}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              aria-pressed={zoom2x}
              className="v5-cta-ghost-dark min-h-[40px] px-3.5 text-xs"
              onClick={() => setZoom2x((z) => !z)}
              type="button"
            >
              {zoom2x ? (
                <>
                  <ZoomOut aria-hidden="true" className="h-4 w-4" />
                  <span>1x</span>
                </>
              ) : (
                <>
                  <ZoomIn aria-hidden="true" className="h-4 w-4" />
                  <span>Zoom 2x</span>
                </>
              )}
            </button>

            <button
              aria-label="Cerrar vista ampliada"
              className="v5-cta-ghost-dark min-h-[40px] px-3.5 text-xs"
              onClick={onClose}
              type="button"
            >
              <X aria-hidden="true" className="h-4 w-4" />
              <span>Cerrar</span>
            </button>
          </div>
        </div>

        <div
          className={cn(
            "relative flex min-h-[360px] flex-1 items-center justify-center overflow-auto bg-[#070c17] p-4",
            selectedShotId === "__360__" && activeSequence && !zoom2x && "cursor-grab",
          )}
          onPointerDown={(e) => {
            if (selectedShotId !== "__360__" || !activeSequence || zoom2x) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = {
              pointerId: e.pointerId,
              startX: e.clientX,
              startFrame: modalFrame,
            };
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current;
            if (!drag || !activeSequence || drag.pointerId !== e.pointerId) return;
            const stepPx = Math.max(
              14,
              (e.currentTarget.clientWidth * 0.68) / activeSequence.frameCount,
            );
            const steps = Math.round((e.clientX - drag.startX) / stepPx);
            setModalFrame(
              wrapIndex(
                drag.startFrame + steps * activeSequence.dragSense,
                activeSequence.frameCount,
              ),
            );
          }}
          onPointerUp={(e) => {
            if (dragRef.current?.pointerId === e.pointerId) {
              dragRef.current = null;
            }
          }}
        >
          <img
            alt={`${model.name} ampliada`}
            className={cn(
              "max-h-[66dvh] w-auto object-contain transition-transform duration-200",
              zoom2x ? "scale-[1.85]" : "scale-100",
            )}
            height={900}
            src={activeImgSrc}
            width={1600}
          />
        </div>

        {activeSequence || galleryShots.length > 0 ? (
          <div className="flex items-center gap-2.5 overflow-x-auto border-t border-white/15 bg-[#050b18] px-5 py-3">
            {activeSequence ? (
              <button
                className={cn(
                  "min-h-[40px] shrink-0 border px-3.5 text-xs font-bold",
                  selectedShotId === "__360__"
                    ? "border-[#ff6e1a] bg-[#ff6e1a] text-[#050b18]"
                    : "border-white/20 text-white hover:border-white/50",
                )}
                onClick={() => {
                  setZoom2x(false);
                  setSelectedShotId("__360__");
                }}
                type="button"
              >
                Rotación 360° ({activeSequence.frameCount} ángulos)
              </button>
            ) : null}

            {galleryShots.map((shot) => (
              <button
                className={cn(
                  "min-h-[40px] shrink-0 border px-3.5 text-xs font-semibold",
                  selectedShotId === shot.id
                    ? "border-[#ff6e1a] bg-[#ff6e1a] text-[#050b18]"
                    : "border-white/20 text-slate-200 hover:border-white/50",
                )}
                key={shot.id}
                onClick={() => setSelectedShotId(shot.id)}
                type="button"
              >
                {shot.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
