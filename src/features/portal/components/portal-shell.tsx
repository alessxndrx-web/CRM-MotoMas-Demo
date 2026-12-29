import { Suspense, type ReactNode } from "react";

import { MobileStickyCTA } from "@/features/portal/components/mobile-sticky-cta";
import { PortalLogo } from "@/features/portal/components/portal-logo";
import { PublicFooter } from "@/features/portal/components/public-footer";
import { PublicHeader } from "@/features/portal/components/public-header";
import { cn } from "@/lib/utils";

export function PortalShell({
  children,
  fontClassName,
}: {
  children: ReactNode;
  fontClassName?: string;
}) {
  return (
    <div className={cn("v5-portal flex min-h-screen flex-col", fontClassName)}>
      <a className="v5-skip-link" href="#contenido-principal">
        Saltar al contenido principal
      </a>

      <Suspense fallback={<HeaderFallback />}>
        <PublicHeader />
      </Suspense>

      <main className="flex-1" id="contenido-principal">
        {children}
      </main>

      <PublicFooter />
      <MobileStickyCTA />
    </div>
  );
}

function HeaderFallback() {
  return (
    <header className="v5-header">
      <div className="v5-header-inner">
        <span className="v5-logo-plate">
          <PortalLogo className="h-8 sm:h-9" />
        </span>
      </div>
    </header>
  );
}
