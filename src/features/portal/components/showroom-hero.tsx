"use client";

/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCw,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import {
  HERO_CAROUSEL_SLIDES,
  type HeroCarouselSlide,
} from "@/data/catalog/showroom-v5";
import { cn } from "@/lib/utils";

const SLIDE_DURATION_MS = 7000;
const preloadedHeroUrls = new Set<string>();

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

type ShowroomHeroProps = {
  slides?: readonly HeroCarouselSlide[];
  selectedBranchId?: string;
  onExploreInShowroom?: (slug: string) => void;
};

export function ShowroomHero({
  slides = HERO_CAROUSEL_SLIDES,
  selectedBranchId,
  onExploreInShowroom,
}: ShowroomHeroProps) {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const [inViewport, setInViewport] = useState(true);
  const [pageHidden, setPageHidden] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const fillRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const elapsedMsRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const total = slides.length;
  const safeIndex = total > 0 ? ((activeIndex % total) + total) % total : 0;
  const activeSlide = slides[safeIndex] ?? null;

  const paintProgressBars = useCallback(
    (currentIdx: number, ratio01: number) => {
      const clamped = Math.max(0, Math.min(1, ratio01));
      fillRefs.current.forEach((el, idx) => {
        if (!el) return;
        if (idx < currentIdx) {
          el.style.transform = "scaleX(1)";
        } else if (idx === currentIdx) {
          el.style.transform = `scaleX(${clamped.toFixed(4)})`;
        } else {
          el.style.transform = "scaleX(0)";
        }
      });
    },
    [],
  );

  const goToSlide = useCallback(
    (targetIdx: number) => {
      if (total <= 0) return;
      const next = ((targetIdx % total) + total) % total;
      elapsedMsRef.current = 0;
      setActiveIndex(next);
      paintProgressBars(next, 0);
    },
    [paintProgressBars, total],
  );

  // Preload next slide scene + motorcycle asset ahead of transition
  useEffect(() => {
    if (total <= 1 || typeof window === "undefined") return;
    const nextSlide = slides[(safeIndex + 1) % total];
    if (!nextSlide) return;

    for (const url of [nextSlide.sceneSrc1080, nextSlide.bikeImageSrc]) {
      if (url && !preloadedHeroUrls.has(url)) {
        preloadedHeroUrls.add(url);
        const img = new Image();
        img.decoding = "async";
        img.src = url;
      }
    }
  }, [safeIndex, slides, total]);

  // Pause when Hero scrolls out of view or browser tab goes to background
  useEffect(() => {
    const el = sectionRef.current;
    const onVis = () => setPageHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);

    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        ([entry]) => {
          if (entry) setInViewport(entry.isIntersecting);
        },
        { threshold: 0.2 },
      );
      io.observe(el);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
    };
  }, []);

  const isAutoPlaying =
    !reducedMotion &&
    !userPaused &&
    !interactionPaused &&
    inViewport &&
    !pageHidden &&
    total > 1;

  // ~7s automatic rotation with GPU scaleX progress bar via requestAnimationFrame
  useEffect(() => {
    paintProgressBars(
      safeIndex,
      reducedMotion ? 1 : elapsedMsRef.current / SLIDE_DURATION_MS,
    );

    if (!isAutoPlaying) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, Math.max(0, now - lastTs));
      lastTs = now;
      elapsedMsRef.current += dt;

      if (elapsedMsRef.current >= SLIDE_DURATION_MS) {
        elapsedMsRef.current = 0;
        const next = (safeIndex + 1) % total;
        setActiveIndex(next);
        paintProgressBars(next, 0);
        return;
      }

      paintProgressBars(safeIndex, elapsedMsRef.current / SLIDE_DURATION_MS);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isAutoPlaying, paintProgressBars, reducedMotion, safeIndex, total]);

  if (!activeSlide) return null;

  const quoteHref = selectedBranchId
    ? `/solicitar-informacion?moto=${encodeURIComponent(activeSlide.slug)}&sucursal=${encodeURIComponent(selectedBranchId)}`
    : `/solicitar-informacion?moto=${encodeURIComponent(activeSlide.slug)}`;

  return (
    <section
      aria-label="Presentación principal de motocicletas MotoMas"
      aria-roledescription="carousel"
      className="v5-hero"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setInteractionPaused(false);
        }
      }}
      onFocus={() => setInteractionPaused(true)}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button, a")) return;
        swipeStartRef.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const start = swipeStartRef.current;
        swipeStartRef.current = null;
        if (!start) return;
        const dx = e.clientX - start.x;
        const dy = e.clientY - start.y;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          goToSlide(dx < 0 ? safeIndex + 1 : safeIndex - 1);
        }
      }}
      ref={sectionRef}
    >
      {/* Crossfading Nicaraguan & Automotive Studio Background Scenes */}
      <div aria-hidden="true" className="v5-hero-scene-layer">
        {slides.map((slide, idx) => (
          <img
            alt=""
            className={cn(
              "v5-hero-scene-img",
              idx === safeIndex && "is-active",
            )}
            decoding={idx === 0 ? "sync" : "async"}
            fetchPriority={idx === 0 ? "high" : "auto"}
            height={756}
            key={slide.slug}
            loading={idx === 0 ? "eager" : "lazy"}
            sizes="100vw"
            src={slide.sceneSrc1080}
            srcSet={`${slide.sceneSrc640} 640w, ${slide.sceneSrc1080} 1080w, ${slide.sceneSrc1600} 1600w`}
            width={1344}
          />
        ))}
      </div>

      {/* Upper Architectural Display Word — sits cleanly in sky/wall clearing */}
      <div aria-hidden="true" className="v5-hero-sky-word" translate="no">
        {activeSlide.backdropWord}
      </div>

      <div aria-hidden="true" className="v5-hero-scrim" />

      {/* Non-Occluded Asymmetric Composition: Headline/Specs/CTAs never hidden behind bike */}
      <div className="v5-hero-grid">
        <div
          aria-atomic="true"
          aria-live={isAutoPlaying ? "off" : "polite"}
          className="v5-hero-copy"
        >
          <div aria-hidden="true" className="v5-orange-rule mb-5" />
          <h1 className="v5-hero-h1" translate="no">
            {activeSlide.headline}
          </h1>
          <p className="v5-hero-telemetry">{activeSlide.telemetryLine}</p>
          <p className="v5-hero-lead">{activeSlide.supportingCopy}</p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link className="v5-cta-orange" href={quoteHref}>
              <span>Solicitar información</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>

            {onExploreInShowroom ? (
              <button
                className="v5-cta-ghost-dark"
                onClick={() => onExploreInShowroom(activeSlide.slug)}
                type="button"
              >
                <RotateCw aria-hidden="true" className="h-4 w-4 text-[#ff6e1a]" />
                <span>Explorar en 360°</span>
              </button>
            ) : (
              <Link
                className="v5-cta-ghost-dark"
                href={`/motocicletas/${activeSlide.slug}`}
              >
                <span>Ver ficha del modelo</span>
              </Link>
            )}
          </div>
        </div>

        {/* Grounded Motorcycle Stage (omitted when background plate already renders integrated bike) */}
        <div className="v5-hero-bike-stage">
          {!activeSlide.fullPlateMode ? (
            <>
              <div aria-hidden="true" className="v5-hero-bike-ground" />
              <img
                alt={activeSlide.headline}
                className="v5-hero-bike-img"
                fetchPriority={safeIndex === 0 ? "high" : "auto"}
                height={activeSlide.bikeImageHeight}
                key={activeSlide.slug}
                src={activeSlide.bikeImageSrc}
                width={activeSlide.bikeImageWidth}
              />
            </>
          ) : null}
        </div>
      </div>

      {/* Synchronized Lower Horizon: Transport Controls + Per-Slide Progress Bars */}
      <div className="v5-hero-horizon">
        <div
          aria-label="Controles de reproducción de portada"
          className="v5-transport-group"
        >
          <button
            aria-label="Motocicleta anterior"
            className="v5-transport-btn"
            onClick={() => goToSlide(safeIndex - 1)}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </button>

          <button
            aria-label={
              userPaused || reducedMotion
                ? "Reanudar rotación automática"
                : "Pausar rotación automática"
            }
            aria-pressed={userPaused || reducedMotion}
            className="v5-transport-btn"
            disabled={reducedMotion}
            onClick={() => setUserPaused((p) => !p)}
            type="button"
          >
            {userPaused || reducedMotion ? (
              <Play aria-hidden="true" className="h-3.5 w-3.5 text-[#ff6e1a]" />
            ) : (
              <Pause aria-hidden="true" className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            aria-label="Siguiente motocicleta"
            className="v5-transport-btn"
            onClick={() => goToSlide(safeIndex + 1)}
            type="button"
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div
          aria-label="Seleccionar escena de portada"
          className="v5-waypoint-list"
          role="tablist"
        >
          {slides.map((slide, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                aria-selected={active}
                className={cn("v5-waypoint", active && "is-active")}
                key={slide.slug}
                onClick={() => goToSlide(idx)}
                role="tab"
                type="button"
              >
                <span className="text-xs font-bold" translate="no">
                  {slide.headline}
                </span>
                <span aria-hidden="true" className="v5-wp-track">
                  <span
                    className="v5-wp-fill"
                    ref={(el) => {
                      fillRefs.current[idx] = el;
                    }}
                    style={{
                      transform:
                        idx < safeIndex
                          ? "scaleX(1)"
                          : idx === safeIndex && reducedMotion
                            ? "scaleX(1)"
                            : "scaleX(0)",
                    }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
