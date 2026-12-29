import Link from "next/link";
import { ArrowRight, RotateCw } from "lucide-react";

import { motorcycles } from "@/data/catalog/motorcycles";
import { showroomV5Models } from "@/data/catalog/showroom-v5";
import { MotorcyclePublicCard } from "@/features/portal/components/motorcycle-public-card";

export default function CatalogPage() {
  const orderedMotorcycles = showroomV5Models
    .map((v5) => motorcycles.find((m) => m.slug === v5.slug))
    .filter((m): m is (typeof motorcycles)[number] => m !== undefined);

  const count360 = showroomV5Models.filter(
    (m) => m.sequences360.length > 0,
  ).length;

  return (
    <>
      <section className="border-b border-white/15 bg-[#050b18] py-12 text-white sm:py-16">
        <div className="v5-shell flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div aria-hidden="true" className="v5-orange-rule mb-4" />
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              Catálogo MotoMas Nicaragua
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#c9d3e0]">
              Explora los {orderedMotorcycles.length} modelos comercializados por
              MotoMas ({count360} con visor interactivo 360° oficial) y solicita
              atención directa en cualquiera de nuestras 13 sucursales.
            </p>
          </div>

          <Link className="v5-cta-ghost-dark" href="/#concesionario">
            <RotateCw aria-hidden="true" className="h-4 w-4 text-[#ff6e1a]" />
            <span>Abrir concesionario virtual</span>
          </Link>
        </div>
      </section>

      <section className="v5-shell py-12 sm:py-16">
        {orderedMotorcycles.length ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {orderedMotorcycles.map((motorcycle) => (
                <MotorcyclePublicCard
                  key={motorcycle.slug}
                  motorcycle={motorcycle}
                />
              ))}
            </div>

            <div className="mt-14 flex flex-col items-start justify-between gap-6 border border-[#12284c]/15 bg-white p-7 sm:flex-row sm:items-center sm:p-9">
              <div>
                <div aria-hidden="true" className="v5-orange-rule mb-3" />
                <h2 className="text-2xl font-extrabold tracking-tight text-[#12284c]">
                  ¿Ya elegiste tu próxima motocicleta?
                </h2>
                <p className="mt-1.5 max-w-xl text-sm leading-6 text-[#46556d]">
                  Envía tu solicitud en línea, selecciona tu sucursal más
                  cercana y recibe un código único para seguir todo tu proceso.
                </p>
              </div>

              <Link className="v5-cta-orange shrink-0" href="/solicitar-informacion">
                <span>Solicitar información</span>
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
            </div>
          </>
        ) : (
          <div className="border border-[#12284c]/15 bg-white p-8 text-center">
            <h2 className="text-2xl font-extrabold text-[#0f1d36]">
              Catálogo en preparación
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[#46556d]">
              Pronto encontrarás aquí los modelos disponibles.
            </p>
          </div>
        )}
      </section>
    </>
  );
}
