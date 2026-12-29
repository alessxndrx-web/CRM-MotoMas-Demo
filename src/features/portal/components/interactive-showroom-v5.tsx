"use client";

/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Grid2x2,
  MapPin,
  RotateCw,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ENGINEERING_CHAPTERS,
  REGIONAL_BRANCH_GROUPS,
  SHOWROOM_SEGMENTS,
  showroomV5Models,
  type ShowroomSegmentId,
  type ShowroomV5Model,
} from "@/data/catalog/showroom-v5";
import { desiredBranches, type DesiredBranchId } from "@/data/operations/leads";
import { Motorcycle360Viewer } from "@/features/portal/components/motorcycle-360-viewer";
import { ShowroomHero } from "@/features/portal/components/showroom-hero";
import { cn } from "@/lib/utils";

export function InteractiveShowroomV5() {
  const [segment, setSegment] = useState<ShowroomSegmentId>("all");
  const [selectedSlug, setSelectedSlug] = useState<string>(
    showroomV5Models[0]?.slug ?? "pulsar-ns200-2027",
  );
  const [selectedBranchId, setSelectedBranchId] =
    useState<DesiredBranchId>("central");
  const [activeEngineeringIdx, setActiveEngineeringIdx] = useState(0);
  const [catalogIndexOpen, setCatalogIndexOpen] = useState(false);

  const showroomRef = useRef<HTMLElement | null>(null);
  const branchesRef = useRef<HTMLElement | null>(null);
  const runwayRef = useRef<HTMLDivElement | null>(null);

  const filteredModels = useMemo(
    () =>
      segment === "all"
        ? showroomV5Models
        : showroomV5Models.filter((item) => item.segment === segment),
    [segment],
  );

  const activeModel: ShowroomV5Model =
    filteredModels.find((item) => item.slug === selectedSlug) ??
    filteredModels[0] ??
    showroomV5Models[0];

  const activeBranch =
    desiredBranches.find((branch) => branch.id === selectedBranchId) ??
    desiredBranches[0];

  const activeEngineering =
    ENGINEERING_CHAPTERS[activeEngineeringIdx] ?? ENGINEERING_CHAPTERS[0];

  const handleExploreFromHero = (slug: string) => {
    setSegment("all");
    setSelectedSlug(slug);
    showroomRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollRunway = (direction: -1 | 1) => {
    const strip = runwayRef.current;
    if (!strip) return;
    strip.scrollBy({ left: direction * 360, behavior: "smooth" });
  };

  const buildQuoteHref = (slug: string, branchId: DesiredBranchId = selectedBranchId) =>
    `/solicitar-informacion?moto=${encodeURIComponent(slug)}&sucursal=${encodeURIComponent(branchId)}`;

  return (
    <>
      {/* ACT I · CINEMATIC HERO CAROUSEL */}
      <ShowroomHero
        onExploreInShowroom={handleExploreFromHero}
        selectedBranchId={selectedBranchId}
      />

      {/* ACT II · VIRTUAL DEALERSHIP & 360° SHOWROOM (V3 64/36 Base + V4 Stages) */}
      <section
        aria-labelledby="v5-showroom-heading"
        className="v5-showroom-section"
        id="concesionario"
        ref={showroomRef}
      >
        <div className="v5-shell">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-5 border-b border-[#12284c]/15 pb-5">
            <div>
              <div aria-hidden="true" className="v5-orange-rule mb-3.5" />
              <h2 className="v5-h2 text-[#12284c]" id="v5-showroom-heading">
                Concesionario virtual 360°
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div
                aria-label="Filtrar motocicletas por categoría"
                className="flex flex-wrap items-center gap-5"
                role="radiogroup"
              >
                {SHOWROOM_SEGMENTS.map((item) => {
                  const isCurrent = item.id === segment;
                  return (
                    <button
                      aria-checked={isCurrent}
                      className={cn("v5-segment-tab", isCurrent && "is-active")}
                      key={item.id}
                      onClick={() => {
                        setSegment(item.id);
                        const nextList =
                          item.id === "all"
                            ? showroomV5Models
                            : showroomV5Models.filter((m) => m.segment === item.id);
                        if (
                          nextList.length > 0 &&
                          !nextList.some((m) => m.slug === selectedSlug)
                        ) {
                          setSelectedSlug(nextList[0].slug);
                        }
                      }}
                      role="radio"
                      type="button"
                    >
                      <span>{item.label}</span>
                      <span className="text-xs font-normal opacity-80">
                        {item.rangeNote}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                className="v5-cta-ghost-light min-h-[42px] px-4"
                onClick={() => setCatalogIndexOpen(true)}
                type="button"
              >
                <Grid2x2 aria-hidden="true" className="h-4 w-4" />
                <span>Índice completo ({showroomV5Models.length})</span>
              </button>
            </div>
          </div>

          {/* 64 / 36 Asymmetric Dealership Diptych */}
          <div className="v5-showroom-diptych">
            <Motorcycle360Viewer model={activeModel} />

            {/* Right Swiss Technical & Commercial Column */}
            <aside aria-live="polite" className="min-w-0">
              <div aria-hidden="true" className="v5-orange-rule mb-4" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-[#46556d]">
                  {activeModel.segmentLabel} · {activeModel.displacementClassLabel}
                </span>
                {activeModel.sequences360.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#12284c]">
                    <RotateCw aria-hidden="true" className="h-3.5 w-3.5 text-[#ff6e1a]" />
                    360° oficial ({activeModel.sequences360.length}{" "}
                    {activeModel.sequences360.length === 1 ? "color" : "colores"})
                  </span>
                ) : null}
              </div>

              <h3
                className="mt-2 text-2xl font-extrabold tracking-tight text-[#0f1d36] sm:text-3xl"
                translate="no"
              >
                {activeModel.name}
              </h3>

              <p className="mt-3 text-base leading-relaxed text-[#46556d]">
                {activeModel.headlineSummary}
              </p>

              <dl className="v5-swiss-ledger mt-6">
                {activeModel.ledgerSpecs.map(([term, detail]) => (
                  <div className="v5-swiss-row" key={term}>
                    <dt>{term}</dt>
                    <dd>{detail}</dd>
                  </div>
                ))}
              </dl>

              {/* Real Functional CRM Commercial Actions (Zero fake forms or invented prices) */}
              <div className="mt-6 grid gap-2.5">
                <Link
                  className="v5-cta-orange w-full"
                  href={buildQuoteHref(activeModel.slug)}
                >
                  <span>Solicitar información</span>
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>

                <Link
                  className="v5-comm-row"
                  href={`/motocicletas/${activeModel.slug}`}
                >
                  <span>Ver ficha completa del modelo</span>
                  <span className="text-xs font-semibold text-[#46556d]">
                    {activeModel.hasVerifiedTechnicalSheet
                      ? "Especificaciones verificadas"
                      : "Detalles y proceso"}
                  </span>
                </Link>

                <Link
                  className="v5-comm-row"
                  href={buildQuoteHref(activeModel.slug)}
                >
                  <span>Consultar financiamiento con asesor</span>
                  <span className="text-xs font-semibold text-[#46556d]">
                    Atención personalizada
                  </span>
                </Link>

                <button
                  className="v5-comm-row"
                  onClick={() =>
                    branchesRef.current?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    })
                  }
                  type="button"
                >
                  <span className="inline-flex items-center gap-2">
                    <MapPin aria-hidden="true" className="h-4 w-4 text-[#ff6e1a]" />
                    <span>Sucursal elegida: {activeBranch.name}</span>
                  </span>
                  <span className="text-xs font-semibold text-[#46556d]">
                    Cambiar sede
                  </span>
                </button>
              </div>
            </aside>
          </div>

          {/* Horizontal 15-Model Runway Selector */}
          <div className="mt-10">
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="text-sm font-bold text-[#12284c]">
                Modelos en exhibición ({filteredModels.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  aria-label="Desplazar pasarela de modelos a la izquierda"
                  className="grid h-10 w-10 place-items-center border border-[#12284c]/20 bg-white text-[#12284c] transition-colors hover:bg-[#12284c] hover:text-white"
                  onClick={() => scrollRunway(-1)}
                  type="button"
                >
                  <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
                </button>
                <button
                  aria-label="Desplazar pasarela de modelos a la derecha"
                  className="grid h-10 w-10 place-items-center border border-[#12284c]/20 bg-white text-[#12284c] transition-colors hover:bg-[#12284c] hover:text-white"
                  onClick={() => scrollRunway(1)}
                  type="button"
                >
                  <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </button>
              </div>
            </div>

            <div
              aria-label="Selector horizontal de motocicletas MotoMas"
              className="v5-runway-strip"
              ref={runwayRef}
              role="listbox"
            >
              {filteredModels.map((item) => {
                const selected = item.slug === activeModel.slug;
                return (
                  <button
                    aria-selected={selected}
                    className={cn("v5-runway-item", selected && "is-active")}
                    key={item.slug}
                    onClick={() => setSelectedSlug(item.slug)}
                    role="option"
                    type="button"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[#46556d]">
                        {item.displacementClassLabel}
                      </span>
                      {item.sequences360.length > 0 ? (
                        <span className="text-xs font-extrabold text-[#ff6e1a]">
                          360°
                        </span>
                      ) : null}
                    </div>

                    <div className="flex h-24 w-full items-center justify-center">
                      <img
                        alt={item.name}
                        className="max-h-24 w-auto max-w-full object-contain"
                        height={145}
                        loading="lazy"
                        src={item.cutoutThumbSrc}
                        width={210}
                      />
                    </div>

                    <strong
                      className="line-clamp-1 text-sm font-bold text-[#0f1d36]"
                      translate="no"
                    >
                      {item.name}
                    </strong>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ACT III · DARK ENGINEERING SPOTLIGHT (#070B13) */}
      <section
        aria-labelledby="v5-engineering-heading"
        className="v5-engineering-section"
        id="ingenieria"
      >
        <div className="v5-shell grid items-center gap-10 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:gap-14">
          <div className="relative flex min-h-[300px] items-center justify-center border border-white/15 bg-[#050b18] p-6 sm:min-h-[400px]">
            <img
              alt={activeEngineering.chapterTitle}
              className="max-h-[360px] w-auto max-w-full object-contain"
              height={activeEngineering.imageHeight}
              key={activeEngineering.id}
              loading="lazy"
              src={activeEngineering.imageSrc}
              width={activeEngineering.imageWidth}
            />
          </div>

          <div>
            <div aria-hidden="true" className="v5-orange-rule mb-4" />
            <h2 className="v5-h2 text-white" id="v5-engineering-heading">
              Ingeniería pensada para la ruta real
            </h2>

            <div className="v5-eng-metric mt-6" translate="no">
              {activeEngineering.metricValue}
              <span>{activeEngineering.metricUnit}</span>
            </div>

            <p className="mt-4 max-w-[54ch] text-base leading-relaxed text-[#c9d3e0]">
              {activeEngineering.description}
            </p>

            <div
              aria-label="Hitos mecánicos verificados"
              className="mt-6 grid gap-1.5"
              role="tablist"
            >
              {ENGINEERING_CHAPTERS.map((chap, idx) => {
                const isSelected = idx === activeEngineeringIdx;
                return (
                  <button
                    aria-selected={isSelected}
                    className={cn("v5-eng-tab", isSelected && "is-active")}
                    key={chap.id}
                    onClick={() => setActiveEngineeringIdx(idx)}
                    role="tab"
                    type="button"
                  >
                    <strong className="text-sm font-bold">
                      {chap.chapterTitle}
                    </strong>
                    <span className="text-xs opacity-75" translate="no">
                      {chap.chapterMeta}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                className="v5-cta-orange"
                href={buildQuoteHref(activeEngineering.slug)}
              >
                <span>Solicitar información de {activeEngineering.modelName}</span>
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ACT IV · 13 NICARAGUAN BRANCHES DIRECTORY (#EEF1F5) */}
      <section
        aria-labelledby="v5-branches-heading"
        className="v5-branches-section"
        id="sucursales"
        ref={branchesRef}
      >
        <div className="v5-shell">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-6">
            <div>
              <div aria-hidden="true" className="v5-orange-rule mb-3.5" />
              <h2 className="v5-h2 text-[#12284c]" id="v5-branches-heading">
                Atención directa en 13 sucursales
              </h2>
            </div>
            <p className="max-w-xl text-base text-[#46556d]">
              Elige la sede donde prefieres recibir seguimiento para tu{" "}
              <strong className="text-[#0f1d36]" translate="no">
                {activeModel.name}
              </strong>
              . Un asesor local revisará tu solicitud paso a paso.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {REGIONAL_BRANCH_GROUPS.map((group) => (
              <div
                className="border-t-2 border-[#12284c] pt-4"
                key={group.region}
              >
                <h3 className="text-lg font-extrabold text-[#12284c]">
                  {group.region}
                </h3>
                <p className="mt-0.5 text-sm text-[#46556d]">
                  {group.regionSummary}
                </p>

                <div className="mt-4 grid gap-2">
                  {group.branches.map((branch) => {
                    const isCurrent = branch.id === selectedBranchId;
                    return (
                      <div
                        className={cn(
                          "v5-branch-row",
                          isCurrent && "is-active",
                        )}
                        key={branch.id}
                      >
                        <button
                          aria-pressed={isCurrent}
                          className="flex flex-1 items-center gap-2 text-left text-sm font-bold text-[#0f1d36] hover:text-[#12284c]"
                          onClick={() => setSelectedBranchId(branch.id)}
                          type="button"
                        >
                          <MapPin
                            aria-hidden="true"
                            className={cn(
                              "h-4 w-4 shrink-0",
                              isCurrent ? "text-[#ff6e1a]" : "text-[#46556d]",
                            )}
                          />
                          <span>{branch.name}</span>
                        </button>

                        <Link
                          className="text-xs font-bold text-[#12284c] underline underline-offset-4 hover:text-[#ff6e1a]"
                          href={buildQuoteHref(activeModel.slug, branch.id)}
                        >
                          Elegir sede
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FULL 15-MODEL CATALOG INDEX DIALOG */}
      {catalogIndexOpen ? (
        <CatalogIndexDialog
          activeSlug={activeModel.slug}
          onClose={() => setCatalogIndexOpen(false)}
          onSelectModel={(slug) => {
            setSegment("all");
            setSelectedSlug(slug);
            setCatalogIndexOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function CatalogIndexDialog({
  activeSlug,
  onSelectModel,
  onClose,
}: {
  activeSlug: string;
  onSelectModel: (slug: string) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  return (
    <dialog
      aria-label="Índice completo de motocicletas MotoMas"
      className="v5-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <div className="flex max-h-[calc(100dvh-28px)] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-white/15 px-5 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-white">
              Catálogo MotoMas ({showroomV5Models.length} modelos)
            </h3>
            <p className="text-xs text-slate-300">
              Selecciona cualquier motocicleta para cargarla en el concesionario virtual 360°.
            </p>
          </div>
          <button
            aria-label="Cerrar índice del catálogo"
            className="v5-cta-ghost-dark min-h-[40px] px-3.5 text-xs"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4" />
            <span>Cerrar</span>
          </button>
        </div>

        <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
          {showroomV5Models.map((item) => {
            const isCurrent = item.slug === activeSlug;
            return (
              <button
                className={cn(
                  "flex items-center gap-3.5 border p-3 text-left transition-colors",
                  isCurrent
                    ? "border-[#ff6e1a] bg-white/10"
                    : "border-white/15 bg-white/[0.03] hover:border-white/40",
                )}
                key={item.slug}
                onClick={() => onSelectModel(item.slug)}
                type="button"
              >
                <img
                  alt={item.name}
                  className="h-16 w-24 shrink-0 object-contain"
                  height={96}
                  loading="lazy"
                  src={item.cutoutThumbSrc}
                  width={140}
                />
                <div className="min-w-0">
                  <strong
                    className="block truncate text-sm font-bold text-white"
                    translate="no"
                  >
                    {item.name}
                  </strong>
                  <span className="mt-0.5 block text-xs text-slate-300">
                    {item.segmentLabel}
                  </span>
                  {item.sequences360.length > 0 ? (
                    <span className="mt-1 inline-block text-xs font-bold text-[#ff833a]">
                      Visor 360° ({item.sequences360.length} colores)
                    </span>
                  ) : (
                    <span className="mt-1 inline-block text-xs text-slate-400">
                      Estudio HD
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
