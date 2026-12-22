import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAuth } from "@/server/auth/context";
import { leadStatusLabels } from "@/server/crm/shared";
import { getPrisma } from "@/server/db/prisma";

const pageSize = 25;
const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeZone: "America/Managua",
});
const selectContact = {
  id: true,
  name: true,
  phone: true,
  createdAt: true,
  branch: { select: { name: true } },
} as const;
const orderBy = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.LeadOrderByWithRelationInput[];
const navClass = "sb-focus inline-flex items-center rounded-lg border border-sb-field px-3 py-2 text-sm font-semibold hover:bg-sb-surface-muted";

export default async function CallCenterHistory({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; q?: string; p?: string }>;
}) {
  const session = await requireAuth();
  if (session.roleEnum !== "CALL_CENTER") notFound();

  const params = await searchParams;
  const kind = params.tipo === "clientes" ? "clientes" : "leads";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const requestedPage = Number(params.p);
  // El historial concede lectura por autoría. No incorpora vínculos de cartera ni de WhatsApp.
  const authored = { createdById: session.uid, archivedAt: null };
  const search = [
    { name: { contains: q, mode: "insensitive" as const } },
    { phone: { contains: q } },
  ];
  const customerWhere = { ...authored, ...(q && { OR: search }) };
  const leadWhere = {
    ...authored,
    ...(q && { OR: [...search, { trackingCode: { contains: q, mode: "insensitive" as const } }] }),
  };
  const db = getPrisma();
  const [leadCount, customerCount] = await Promise.all([
    db.lead.count({ where: leadWhere }),
    db.customer.count({ where: customerWhere }),
  ]);
  const count = kind === "leads" ? leadCount : customerCount;
  const lastPage = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Number.isSafeInteger(requestedPage)
    ? Math.max(1, Math.min(lastPage, requestedPage))
    : 1;
  const pagination = { orderBy, take: pageSize, skip: (currentPage - 1) * pageSize };
  const records = kind === "leads"
    ? (await db.lead.findMany({
        ...pagination,
        where: leadWhere,
        select: { ...selectContact, trackingCode: true, motorcycleInterest: true, status: true },
      })).map(({ trackingCode, motorcycleInterest, status, ...contact }) => ({
        ...contact, lead: { trackingCode, motorcycleInterest, status },
      }))
    : (await db.customer.findMany({ ...pagination, where: customerWhere, select: selectContact }))
        .map((contact) => ({ ...contact, lead: null }));

  const href = (type: typeof kind, page = 1) =>
    `?${new URLSearchParams({ tipo: type, q, p: String(page) })}`;

  return (
    <section className="space-y-5 text-sb-text">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mis registros</h1>
          <p className="mt-1 text-sm text-sb-text-muted">Leads y clientes que registraste en cualquier sucursal.</p>
        </div>
        <Link className={navClass} href="/panel/clientes/atencion">Volver a Comunicaciones</Link>
      </header>

      <Card className="space-y-4 p-4">
        <nav aria-label="Tipo de registro" className="flex flex-wrap gap-2">
          <Link className={`${navClass} aria-[current=page]:border-sb-accent aria-[current=page]:text-sb-accent`} aria-current={kind === "leads" ? "page" : undefined} href={href("leads")}>Leads ({leadCount})</Link>
          <Link className={`${navClass} aria-[current=page]:border-sb-accent aria-[current=page]:text-sb-accent`} aria-current={kind === "clientes" ? "page" : undefined} href={href("clientes")}>Clientes ({customerCount})</Link>
        </nav>
        <form className="flex flex-wrap gap-2">
          <input type="hidden" name="tipo" value={kind} />
          <input aria-label="Buscar registros" name="q" defaultValue={q} maxLength={100}
            placeholder={kind === "leads" ? "Nombre, teléfono o código" : "Nombre o teléfono"}
            className="sb-focus min-w-40 grow rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sm" />
          <Button type="submit">Buscar</Button>
        </form>
      </Card>

      <Card className="overflow-hidden">
        {records.length === 0 ? (
          <p className="p-5 text-sm text-sb-text-muted">{q ? "No hay coincidencias." : "Todavía no tienes registros en esta lista."}</p>
        ) : (
          <ul className="divide-y divide-sb-border">
            {records.map((record) => (
              <li key={record.id} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:gap-4">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{record.name}</p>
                  <p className="break-words text-sb-text-muted">{record.phone}</p>
                  {record.lead && <p className="break-words text-sb-text-muted">{record.lead.trackingCode}{record.lead.motorcycleInterest && ` · ${record.lead.motorcycleInterest}`}</p>}
                </div>
                <div>
                  <p>{record.branch.name}</p>
                  {record.lead && <p className="text-sb-text-muted">{leadStatusLabels[record.lead.status]}</p>}
                </div>
                <time className="text-sb-text-muted" dateTime={record.createdAt.toISOString()}>{dateFormat.format(record.createdAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {lastPage > 1 && (
        <nav aria-label="Páginas de mis registros" className="flex flex-wrap items-center gap-3 text-sm">
          {currentPage > 1 && <Link className={navClass} href={href(kind, currentPage - 1)}>Anterior</Link>}
          <span className="text-sb-text-muted">Página {currentPage} de {lastPage}</span>
          {currentPage < lastPage && <Link className={navClass} href={href(kind, currentPage + 1)}>Siguiente</Link>}
        </nav>
      )}
    </section>
  );
}
