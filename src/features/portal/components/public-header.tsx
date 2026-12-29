"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, Menu, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { PortalLogo } from "@/features/portal/components/portal-logo";

const commercialNav = [
  { href: "/#concesionario", matchPath: "/", label: "Concesionario 360°" },
  { href: "/catalogo", matchPath: "/catalogo", label: "Catálogo" },
  { href: "/#ingenieria", matchPath: null, label: "Ingeniería" },
  { href: "/#sucursales", matchPath: null, label: "13 sucursales" },
] as const;

const trackingNav = [
  { href: "/consultar-expediente", label: "Consultar solicitud" },
  { href: "/mi-credito", label: "Mi crédito" },
  { href: "/mi-reserva", label: "Mi reserva" },
  { href: "/mi-entrega", label: "Mi entrega" },
] as const;

const preservedParams = ["codigo", "expediente", "telefono", "cedula"] as const;

export function PublicHeader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [clientMenuOpen, setClientMenuOpen] = useState(false);
  const clientMenuRef = useRef<HTMLDivElement | null>(null);

  const trackingQuery = useMemo(() => {
    const params = new URLSearchParams();
    preservedParams.forEach((key) => {
      const value = searchParams.get(key);
      if (value?.trim()) params.set(key, value.trim());
    });
    const str = params.toString();
    return str ? `?${str}` : "";
  }, [searchParams]);

  const isTrackingRoute = trackingNav.some((item) =>
    pathname.startsWith(item.href),
  );

  return (
    <header className="v5-header">
      <div className="v5-header-inner">
        <div className="flex items-center gap-8">
          <Link
            aria-label="MotoMas Nicaragua, ir al inicio"
            className="inline-flex min-h-[44px] shrink-0 items-center"
            href="/"
            onClick={() => {
              setMobileOpen(false);
              setClientMenuOpen(false);
            }}
          >
            <span className="v5-logo-plate">
              <PortalLogo className="h-8 sm:h-9" />
            </span>
          </Link>

          <nav
            aria-label="Navegación principal"
            className="hidden items-center gap-7 lg:flex"
          >
            {commercialNav.map((item) => {
              const active =
                item.matchPath === "/"
                  ? pathname === "/"
                  : item.matchPath
                    ? pathname.startsWith(item.matchPath)
                    : false;
              return (
                <Link
                  aria-current={active ? "page" : undefined}
                  className="v5-nav-link"
                  href={item.href}
                  key={item.href}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-4 lg:flex">
          {/* Separated Client Tracking Menu */}
          <div
            className="relative"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setClientMenuOpen(false);
              }
            }}
            ref={clientMenuRef}
          >
            <button
              aria-current={isTrackingRoute ? "page" : undefined}
              aria-expanded={clientMenuOpen}
              aria-haspopup="menu"
              className="v5-nav-link gap-1.5"
              onClick={() => setClientMenuOpen((v) => !v)}
              type="button"
            >
              <span>Acceso clientes</span>
              <ChevronDown
                aria-hidden="true"
                className="h-3.5 w-3.5 text-[#ff6e1a]"
              />
            </button>

            {clientMenuOpen ? (
              <div
                aria-label="Seguimiento de trámites activos"
                className="absolute right-0 top-full z-50 mt-1 w-56 border border-white/15 bg-[#050b18] p-1.5 shadow-2xl"
                role="menu"
              >
                {trackingNav.map((item) => {
                  const active = pathname.startsWith(item.href);
                  return (
                    <Link
                      aria-current={active ? "page" : undefined}
                      className="block px-3.5 py-2.5 text-sm font-semibold text-[#c9d3e0] transition-colors hover:bg-white/10 hover:text-white"
                      href={`${item.href}${trackingQuery}`}
                      key={item.href}
                      onClick={() => setClientMenuOpen(false)}
                      role="menuitem"
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>

          <span aria-hidden="true" className="h-5 w-px bg-white/15" />

          <Link className="v5-cta-orange min-h-[42px] px-5" href="/solicitar-informacion">
            Solicitar información
          </Link>
        </div>

        <button
          aria-controls="portal-mobile-nav"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
          className="grid h-11 w-11 place-items-center border border-white/20 text-white transition-colors hover:bg-white/10 lg:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          type="button"
        >
          {mobileOpen ? (
            <X aria-hidden="true" className="h-5 w-5" />
          ) : (
            <Menu aria-hidden="true" className="h-5 w-5" />
          )}
        </button>
      </div>

      {mobileOpen ? (
        <div
          className="border-t border-white/15 bg-[#050b18] px-4 py-5 lg:hidden"
          id="portal-mobile-nav"
        >
          <nav aria-label="Navegación móvil" className="mx-auto max-w-[1380px]">
            <div className="grid border-t border-white/15">
              {commercialNav.map((item) => (
                <Link
                  className="border-b border-white/15 py-3.5 text-base font-bold text-white transition-colors hover:text-[#ff833a]"
                  href={item.href}
                  key={item.href}
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="mt-5">
              <p className="text-xs font-bold text-[#c9d3e0]">
                Seguimiento de solicitud activa
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {trackingNav.map((item) => (
                  <Link
                    className="border border-white/15 bg-white/[0.03] px-3 py-2.5 text-sm font-semibold text-[#c9d3e0] transition-colors hover:border-[#ff6e1a] hover:text-white"
                    href={`${item.href}${trackingQuery}`}
                    key={item.href}
                    onClick={() => setMobileOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>

            <Link
              className="v5-cta-orange mt-5 w-full"
              href="/solicitar-informacion"
              onClick={() => setMobileOpen(false)}
            >
              Solicitar información
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
