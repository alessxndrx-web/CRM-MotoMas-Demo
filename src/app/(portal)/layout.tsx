import type { Metadata } from "next";
import { Hanken_Grotesk, Unbounded } from "next/font/google";
import type { ReactNode } from "react";

import { PortalShell } from "@/features/portal/components/portal-shell";
import "./portal-v5.css";

const unbounded = Unbounded({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
  variable: "--font-v5-display",
});

const hankenGrotesk = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-v5-body",
});

export const metadata: Metadata = {
  title: "MotoMas Nicaragua · Concesionario Virtual y Seguimiento",
  description:
    "Explora las motocicletas comercializadas por MotoMas en Nicaragua con visualización oficial 360°, solicita información en nuestras 13 sucursales y consulta el estado de tu proceso.",
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <PortalShell fontClassName={`${unbounded.variable} ${hankenGrotesk.variable}`}>
      {children}
    </PortalShell>
  );
}
