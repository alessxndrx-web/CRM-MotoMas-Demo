/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { ArrowRight, Bike, RotateCw } from "lucide-react";

import { type PublicMotorcycle } from "@/data/catalog/motorcycles";
import { getShowroomV5ModelBySlug } from "@/data/catalog/showroom-v5";
import { cn } from "@/lib/utils";

export function MotorcyclePublicCard({
  className,
  motorcycle,
}: {
  className?: string;
  motorcycle: PublicMotorcycle;
}) {
  const v5Model = getShowroomV5ModelBySlug(motorcycle.slug);
  const image = v5Model?.cutoutFullSrc ?? motorcycle.images[0] ?? null;
  const imgWidth = v5Model?.cutoutWidth ?? 800;
  const imgHeight = v5Model?.cutoutHeight ?? 600;
  const colorCount360 = v5Model?.sequences360.length ?? 0;

  return (
    <article
      className={cn(
        "group relative flex h-full flex-col border border-[#12284c]/15 bg-white transition-colors hover:border-[#12284c]",
        className,
      )}
    >
      <div className="relative flex aspect-[4/3] items-end justify-center overflow-hidden bg-[#eef1f5] px-4 pb-5 pt-6">
        {image ? (
          <>
            <img
              alt={motorcycle.name}
              className="relative z-10 max-h-full max-w-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.035] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              height={imgHeight}
              loading="lazy"
              src={image}
              width={imgWidth}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3 left-[16%] right-[16%] h-4 rounded-[100%] bg-[radial-gradient(ellipse_at_center,rgba(12,24,46,0.34)_0%,rgba(12,24,46,0.1)_58%,transparent_100%)]"
            />
          </>
        ) : (
          <div className="grid h-full w-full place-items-center text-slate-300">
            <Bike aria-hidden="true" className="h-10 w-10" />
          </div>
        )}

        {colorCount360 > 0 ? (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 bg-[#050b18]/88 px-2.5 py-1 text-xs font-bold text-white">
            <RotateCw aria-hidden="true" className="h-3 w-3 text-[#ff6e1a]" />
            <span>360°</span>
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col border-t border-[#12284c]/12 p-5">
        {v5Model ? (
          <span className="text-xs font-semibold text-[#46556d]">
            {v5Model.segmentLabel} · {v5Model.displacementClassLabel}
          </span>
        ) : null}

        <h2
          className="mt-1 text-lg font-extrabold leading-snug tracking-tight text-[#0f1d36]"
          translate="no"
        >
          <Link
            className="after:absolute after:inset-0 focus-visible:outline-none"
            href={`/motocicletas/${motorcycle.slug}`}
          >
            {motorcycle.name}
          </Link>
        </h2>

        <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#46556d]">
          {motorcycle.shortDescription ??
            "Explora el modelo y consulta su ficha completa con un asesor."}
        </p>

        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#12284c] group-hover:text-[#ff6e1a]">
            <span>{colorCount360 > 0 ? "Explorar 360°" : "Ver modelo"}</span>
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </span>

          <Link
            className="relative z-10 inline-flex min-h-[38px] items-center justify-center border border-[#12284c]/20 bg-white px-3 text-xs font-bold text-[#12284c] transition-colors hover:border-[#ff6e1a] hover:bg-[#ff6e1a] hover:text-[#050b18]"
            href={`/solicitar-informacion?moto=${motorcycle.slug}`}
          >
            Solicitar información
          </Link>
        </div>
      </div>
    </article>
  );
}
