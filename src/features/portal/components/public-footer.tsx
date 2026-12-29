import Link from "next/link";

import { PortalLogo } from "@/features/portal/components/portal-logo";

const showroomLinks = [
  { href: "/#concesionario", label: "Concesionario virtual 360°" },
  { href: "/catalogo", label: "Catálogo completo (15 modelos)" },
  { href: "/#sucursales", label: "13 sucursales en Nicaragua" },
  { href: "/solicitar-informacion", label: "Solicitar información" },
];

const clientLinks = [
  { href: "/consultar-expediente", label: "Consultar solicitud" },
  { href: "/mi-credito", label: "Mi crédito" },
  { href: "/mi-reserva", label: "Mi reserva" },
  { href: "/mi-entrega", label: "Mi entrega" },
];

export function PublicFooter() {
  return (
    <footer className="border-t border-white/15 bg-[#050b18] text-[#f3f6fb]">
      <div className="v5-shell grid gap-10 py-12 md:grid-cols-[1.35fr_1fr_1fr]">
        <div>
          <span className="v5-logo-plate">
            <PortalLogo className="h-9" />
          </span>
          <p className="mt-4 max-w-md text-sm leading-6 text-[#c9d3e0]">
            Explora los modelos comercializados por MotoMas en Nicaragua, elige
            tu sucursal de atención y recibe seguimiento directo de un asesor.
          </p>
        </div>

        <div>
          <p className="text-sm font-bold text-white">Showroom y atención</p>
          <div className="mt-3.5 grid gap-2.5">
            {showroomLinks.map((item) => (
              <Link
                className="text-sm text-[#c9d3e0] transition-colors hover:text-[#ff833a]"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>

        <div>
          <p className="text-sm font-bold text-white">
            Seguimiento para clientes
          </p>
          <div className="mt-3.5 grid gap-2.5">
            {clientLinks.map((item) => (
              <Link
                className="text-sm text-[#c9d3e0] transition-colors hover:text-[#ff833a]"
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom bar clears the fixed mobile conversion bar cleanly */}
      <div className="border-t border-white/10">
        <div className="v5-shell flex flex-wrap items-center justify-between gap-3 pb-24 pt-5 text-xs text-[#c9d3e0] lg:pb-6">
          <span>MotoMas Nicaragua · Atención personalizada en 13 sucursales.</span>
          <span translate="no">MOTOMAS — BEYOND THE ROAD</span>
        </div>
      </div>
    </footer>
  );
}
