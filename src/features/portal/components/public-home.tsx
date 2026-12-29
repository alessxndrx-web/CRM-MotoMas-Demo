import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  CreditCard,
  FileSearch,
  Truck,
  type LucideIcon,
} from "lucide-react";

import { InteractiveShowroomV5 } from "@/features/portal/components/interactive-showroom-v5";

const clientTrackingTools: ReadonlyArray<{
  icon: LucideIcon;
  label: string;
  href: string;
  description: string;
}> = [
  {
    icon: FileSearch,
    label: "Consultar solicitud",
    href: "/consultar-expediente",
    description: "Revisa el estado general de tu código o expediente activo.",
  },
  {
    icon: CreditCard,
    label: "Mi crédito",
    href: "/mi-credito",
    description: "Consulta el seguimiento de tu evaluación de crédito.",
  },
  {
    icon: CalendarCheck,
    label: "Mi reserva",
    href: "/mi-reserva",
    description: "Verifica el avance y comprobantes de tu reserva.",
  },
  {
    icon: Truck,
    label: "Mi entrega",
    href: "/mi-entrega",
    description: "Sigue la preparación y entrega en tu sucursal.",
  },
];

export function PublicHome() {
  return (
    <>
      <InteractiveShowroomV5 />

      {/* ACT V · SEPARATED CLIENT PROCESS TRACKING STRIP */}
      <section
        aria-labelledby="v5-client-tracking-heading"
        className="border-t border-[#12284c]/15 bg-white py-14"
        id="seguimiento-clientes"
      >
        <div className="v5-shell">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div aria-hidden="true" className="v5-orange-rule mb-3" />
              <h2
                className="v5-h2 text-[#12284c]"
                id="v5-client-tracking-heading"
              >
                ¿Ya iniciaste tu proceso en MotoMas?
              </h2>
            </div>
            <Link className="v5-cta-ghost-light" href="/catalogo">
              <span>Ver catálogo completo</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {clientTrackingTools.map((tool) => (
              <Link
                className="group flex flex-col justify-between border border-[#12284c]/15 bg-[#eef1f5]/55 p-5 transition-colors hover:border-[#12284c] hover:bg-white"
                href={tool.href}
                key={tool.href}
              >
                <div>
                  <tool.icon
                    aria-hidden="true"
                    className="h-5 w-5 text-[#12284c]"
                  />
                  <h3 className="mt-3.5 text-base font-extrabold text-[#0f1d36]">
                    {tool.label}
                  </h3>
                  <p className="mt-1.5 text-sm text-[#46556d]">
                    {tool.description}
                  </p>
                </div>

                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#12284c] group-hover:text-[#ff6e1a]">
                  <span>Abrir consulta</span>
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
