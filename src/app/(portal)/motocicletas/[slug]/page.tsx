import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  CreditCard,
  FileSearch,
  MessageSquare,
  Truck,
  type LucideIcon,
} from "lucide-react";

import { getMotorcycleBySlug, motorcycles } from "@/data/catalog/motorcycles";
import { getShowroomV5ModelBySlug } from "@/data/catalog/showroom-v5";
import { Motorcycle360Viewer } from "@/features/portal/components/motorcycle-360-viewer";

type MotorcycleDetailPageProps = {
  params: Promise<{ slug: string }>;
};

const processSteps = [
  "Solicitas información",
  "La sucursal revisa tu solicitud",
  "Un asesor te contacta",
  "Cotización y seguimiento",
  "Reserva y entrega",
];

const consultLinks: { icon: LucideIcon; label: string; href: string }[] = [
  { icon: FileSearch, label: "Consultar solicitud", href: "/consultar-expediente" },
  { icon: CreditCard, label: "Mi crédito", href: "/mi-credito" },
  { icon: CalendarCheck, label: "Mi reserva", href: "/mi-reserva" },
  { icon: Truck, label: "Mi entrega", href: "/mi-entrega" },
];

export default async function MotorcycleDetailPage({
  params,
}: MotorcycleDetailPageProps) {
  const { slug } = await params;
  const motorcycle = getMotorcycleBySlug(slug);
  const v5Model = getShowroomV5ModelBySlug(slug);

  if (!motorcycle || !v5Model) notFound();

  const summary = motorcycle.description ?? motorcycle.shortDescription;
  const hasSpecs = motorcycle.technicalSpecs.length > 0;

  return (
    <section className="bg-[#eef1f5]">
      <div className="border-b border-[#12284c]/15 bg-white py-8 lg:py-12">
        <div className="v5-shell">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link
              className="inline-flex min-h-[40px] items-center gap-2 text-sm font-bold text-[#12284c] transition-colors hover:text-[#ff6e1a]"
              href="/catalogo"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              <span>Volver al catálogo</span>
            </Link>

            <span className="text-sm font-semibold text-[#46556d]">
              {v5Model.segmentLabel} · {v5Model.displacementClassLabel}
            </span>
          </div>

          <div className="v5-showroom-diptych mt-6">
            {/* Reusable Official 360° / Grounded Studio Showroom Component */}
            <Motorcycle360Viewer model={v5Model} />

            {/* Verified Model Information & Conversion Column */}
            <div>
              <div aria-hidden="true" className="v5-orange-rule mb-4" />
              <h1
                className="text-3xl font-extrabold tracking-tight text-[#0f1d36] sm:text-4xl lg:text-5xl"
                translate="no"
              >
                {motorcycle.name}
              </h1>

              {/* Sparse-data safe per PROJECT_RULES §17: states no invented spec, price, or financing rate */}
              <p className="mt-4 text-base leading-7 text-[#46556d]">
                {summary ??
                  "Consulta la ficha completa de este modelo con un asesor de la sucursal que elijas."}
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link
                  className="v5-cta-orange w-full sm:w-auto"
                  href={`/solicitar-informacion?moto=${motorcycle.slug}`}
                >
                  <span>Solicitar información</span>
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <Link
                  className="v5-cta-ghost-light w-full sm:w-auto"
                  href="/catalogo"
                >
                  <span>Ver catálogo</span>
                </Link>
              </div>

              {hasSpecs ? (
                <div className="mt-8">
                  <h2 className="text-sm font-bold text-[#12284c]">
                    Características verificadas
                  </h2>
                  <ul className="mt-3 grid gap-2 border-t border-[#12284c]/15 pt-3">
                    {motorcycle.technicalSpecs.map((spec) => (
                      <li
                        className="flex items-start gap-2.5 border-b border-[#12284c]/10 pb-2.5 text-sm leading-6 text-[#0f1d36]"
                        key={spec}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 bg-[#ff6e1a]"
                        />
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="mt-8 flex items-start gap-3 border border-[#12284c]/15 bg-[#eef1f5] p-4">
                  <MessageSquare
                    aria-hidden="true"
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#12284c]"
                  />
                  <p className="text-sm leading-6 text-[#46556d]">
                    Un asesor de tu sucursal puede brindarte la ficha técnica
                    completa, los colores en inventario y las opciones de compra
                    de este modelo.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="v5-shell py-12">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="border border-[#12284c]/15 bg-white p-6 sm:p-7">
            <h2 className="text-xl font-extrabold tracking-tight text-[#12284c]">
              Cómo sigue tu proceso
            </h2>
            <ol className="mt-5 grid gap-3">
              {processSteps.map((step, index) => (
                <li className="flex items-center gap-3" key={step}>
                  <span className="grid h-8 w-8 shrink-0 place-items-center bg-[#12284c] text-sm font-bold text-white">
                    {index + 1}
                  </span>
                  <span className="text-sm font-semibold text-[#0f1d36]">
                    {step}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div className="border border-[#12284c]/15 bg-white p-6 sm:p-7">
            <h2 className="text-xl font-extrabold tracking-tight text-[#12284c]">
              También puedes consultar
            </h2>
            <div className="mt-5 grid gap-2.5">
              {consultLinks.map((item) => (
                <Link
                  className="group flex items-center gap-3 border border-[#12284c]/15 bg-[#eef1f5]/50 p-3 transition-colors hover:border-[#12284c] hover:bg-white"
                  href={item.href}
                  key={item.href}
                >
                  <item.icon
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[#12284c]"
                  />
                  <span className="flex-1 text-sm font-bold text-[#0f1d36]">
                    {item.label}
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4 text-[#46556d] transition-transform group-hover:translate-x-0.5 group-hover:text-[#ff6e1a]"
                  />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function generateStaticParams() {
  return motorcycles.map((motorcycle) => ({ slug: motorcycle.slug }));
}
