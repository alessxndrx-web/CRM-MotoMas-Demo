"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";

export function MobileStickyCTA() {
  const pathname = usePathname();
  if (pathname.startsWith("/solicitar-informacion")) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-[#050b18]/95 p-3 backdrop-blur-md lg:hidden">
      <Link className="v5-cta-orange w-full" href="/solicitar-informacion">
        <span>Solicitar información</span>
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </div>
  );
}
