import { Phone } from "lucide-react";
import { notFound } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { CustomerDetailPanel } from "@/features/operations/modules/customers-db/customer-detail-panel";
import { Desk } from "@/features/operations/modules/customers-db/desk";
import { MotorcycleBillingForm } from "@/features/operations/modules/customers-db/motorcycle-billing-form";
import { getCustomerBilling } from "@/server/billing-requests/queries";
import {
  canChangeCustomerBranch,
  canManagePaymentRequests,
  canManageSales,
  canOperateCrm,
  canOperateExpedientes,
  getCrmScopeForUser,
  isGlobalScopeRole,
} from "@/server/auth/access";
import { requireAuth } from "@/server/auth/context";
import { listActiveBranches } from "@/server/branches/queries";
import { getCustomerDetail } from "@/server/crm/queries";
import { isDatabaseConfigured } from "@/server/db/prisma";

export const dynamic = "force-dynamic";

/**
 * Patch CRM-AUD2 — `/panel/clientes/[customerId]`.
 *
 * La auditoría CRM-AUD1 dejó esto como el hueco de navegación más grande del
 * CRM: **el cliente sólo existía como fila de una lista.** Sus leads,
 * expedientes, créditos, reservas, cobros y ventas no eran alcanzables desde él,
 * así que entender la situación de una persona exigía cruzar seis pantallas
 * sabiendo de antemano que cada registro existía.
 *
 * ## La autorización
 *
 * `getCustomerDetail` aplica el alcance del solicitante **dentro de la consulta**
 * y devuelve `null` para un cliente fuera de él — el identificador de la URL no
 * es una llave. `notFound()` no distingue «no existe» de «no es tuyo», que es
 * justo lo que no debe distinguir.
 *
 * El alcance sale de `getCrmScopeForUser`, el mismo que recorta la lista: un
 * vendedor llega a su cartera y a los clientes de sus leads y expedientes; un
 * líder y un gerente, a su sucursal; un administrador, a todo.
 */
export default async function CustomerDetailPage({
  params,searchParams,
}: {
  searchParams:Promise<{line?:string}>;
  params: Promise<{ customerId: string }>;
}) {
  const session = await requireAuth();
  if (!canOperateCrm(session.roleEnum)) notFound();
  if (!isDatabaseConfigured()) notFound();

  const { customerId } = await params;
  const scope = getCrmScopeForUser(
    session.roleEnum,
    session.branchId,
    session.uid,
  );
  const detail = await getCustomerDetail(scope, customerId);
  if (!detail) notFound();

  // Patch CRM-INT1. El Gerente cede clientes de su sucursal; el Administrador
  // mueve cualquiera. La acción lo vuelve a comprobar: esto sólo decide si se
  // dibuja el control.
  const canChangeBranch =
    canChangeCustomerBranch(session.roleEnum) &&
    (isGlobalScopeRole(session.roleEnum) ||
      detail.customer.branchCode === session.branchId);
  const [branches, billing] = await Promise.all([
    canChangeBranch ? listActiveBranches() : [],
    process.env.ENABLE_MOTORCYCLE_BILLING_REQUESTS === "true" ? getCustomerBilling(session, customerId) : null,
  ]);
  const { customer } = detail;
  const phone = customer.phone.replace(/[^+\d]/g, "");
  const now = new Date();
  const canCreateExpediente = canOperateExpedientes(session.roleEnum);

  return (
    <section className="space-y-4">
      <PageHeader
        breadcrumbs={[
          { label: "Clientes", href: "/panel/clientes" },
          { label: customer.name },
        ]}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{customer.phone}</span>
          <span>{customer.branchName}</span>
          <span>{customer.assignedSellerName ? `Atiende ${customer.assignedSellerName}` : "Sin vendedor asignado"}</span>
        </span>}
        title={<span className="break-words">{customer.name}</span>}
        actions={phone && <a href={`tel:${phone}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Phone aria-hidden className="size-4" /> Llamar
        </a>}
      />
      <Desk
        id={customerId}
        line={(await searchParams).line}
        now={now}
        newFile={canCreateExpediente && !detail.expedientes.length ? {
          branchCode: customer.branchCode ?? "",
          motorcycleInterest: detail.originLead?.motorcycleInterest ?? null,
        } : undefined}
      />
      {billing && <MotorcycleBillingForm data={billing} />}
      <details className="rounded-xl border border-sb-border bg-sb-surface px-4 py-3 shadow-sm sm:px-5">
        <summary className="sb-focus cursor-pointer rounded-lg py-1 font-semibold text-sb-text">
          Actividad, operaciones e historial
        </summary>
        <div className="pt-4">
          <CustomerDetailPanel
            branches={branches}
            canChangeBranch={canChangeBranch}
            canCreateExpediente={canCreateExpediente}
            canRequestPayment={canManagePaymentRequests(session.roleEnum)}
            canViewSaleDetails={canManageSales(session.roleEnum)}
            detail={detail}
            nowIso={now.toISOString()}
          />
        </div>
      </details>
    </section>
  );
}
