import { ChevronLeft, ChevronRight, Eye, MessageCircle, RefreshCw, Search } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import { getWhatsAppSupervision } from "@/server/marketing/conversations/queries";
import { whatsAppMessageStatusLabels } from "@/server/whatsapp/shared";

export const dynamic = "force-dynamic";

const path = "/panel/marketing/conversaciones";
const dateFormat = new Intl.DateTimeFormat("es-NI", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Managua",
});
const fieldStyle = "sb-focus h-10 w-full rounded-lg border border-slate-300 bg-sb-surface px-3 text-sm text-slate-900";

type SearchParams = Record<string, string | string[] | undefined>;

function readText(value: SearchParams[string], maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function readPage(value: SearchParams[string]) {
  const page = typeof value === "string" && /^[0-9]{1,5}$/.test(value) ? Number(value) : 1;
  return Math.max(1, Math.min(page, 10_000));
}

export default async function WhatsAppSupervisionPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const filters = {
    branch: readText(params.sucursal, 100),
    search: readText(params.buscar, 100),
    thread: readText(params.conversacion, 160),
    page: readPage(params.pagina),
    messagePage: readPage(params.mensajes),
  };
  const data = await getWhatsAppSupervision(filters);
  const heading = (
    <PageHeader
      title="Supervisión de WhatsApp"
      description="Consulta las conversaciones de los asesores con clientes y leads de las sucursales autorizadas."
      breadcrumbs={[{ label: "Marketing", href: "/panel/marketing" }, { label: "Conversaciones" }]}
    />
  );

  if (!data) {
    return (
      <section className="space-y-5">
        {heading}
        <Card className="p-5">
          <EmptyState
            icon={Eye}
            title="Acceso restringido"
            description="Solicita a un administrador el permiso de supervisión de WhatsApp para tus sucursales."
          />
        </Card>
      </section>
    );
  }

  function href({ page = filters.page, thread = "", messagePage = 1 } = {}) {
    const query = new URLSearchParams();
    if (filters.branch) query.set("sucursal", filters.branch);
    if (filters.search) query.set("buscar", filters.search);
    if (page > 1) query.set("pagina", String(page));
    if (thread) query.set("conversacion", thread);
    if (messagePage > 1) query.set("mensajes", String(messagePage));
    return query.size ? `${path}?${query}` : path;
  }

  const { thread } = data;
  return (
    <section className="space-y-5">
      {heading}
      <Card className="p-4">
        <form action={path} className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
          <label className="space-y-1.5 text-sm font-medium text-slate-700">
            <span>Cliente o asesor</span>
            <input className={fieldStyle} maxLength={100} name="buscar" type="search" defaultValue={filters.search} />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-slate-700">
            <span>Sucursal</span>
            <select className={fieldStyle} name="sucursal" defaultValue={filters.branch}>
              <option value="">Sucursales autorizadas</option>
              {data.branches.map((branch) => <option key={branch.code} value={branch.code}>{branch.name}</option>)}
            </select>
          </label>
          <Button type="submit">
            <Search aria-hidden className="size-4" />
            Buscar
          </Button>
        </form>
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(16rem,2fr)_minmax(0,3fr)]">
        <Card className={cn("min-w-0 overflow-hidden", thread && "hidden lg:block")}>
          <h3 className="border-b border-slate-200 px-4 py-3 font-semibold text-slate-900">Conversaciones</h3>
          {data.conversations.length ? (
            <ol className="divide-y divide-slate-200">
              {data.conversations.map((conversation) => {
                const selected = thread?.recordId === conversation.recordId
                  && thread?.kind === conversation.kind && thread?.lineId === conversation.lineId;
                return (
                  <li key={conversation.anchorId}>
                    <Link
                      aria-current={selected ? "page" : undefined}
                      className={cn(
                        "sb-focus block min-w-0 border-l-4 border-transparent px-4 py-3 hover:bg-slate-50",
                        selected && "border-blue-500 bg-slate-50",
                      )}
                      href={href({ thread: conversation.anchorId })}
                      prefetch={false}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <p className="min-w-0 break-words font-semibold text-slate-900">{conversation.contact}</p>
                        <time dateTime={conversation.lastAt.toISOString()} className="text-xs text-slate-500">
                          {dateFormat.format(conversation.lastAt)}
                        </time>
                      </div>
                      <p className="mt-1 break-words text-sm text-slate-700">{conversation.advisor}</p>
                      <p className="mt-1 break-words text-xs text-slate-500">{conversation.branch} · {conversation.line}</p>
                    </Link>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="p-4">
              <EmptyState icon={MessageCircle} title="Sin conversaciones" description="No hay conversaciones para esta búsqueda." />
            </div>
          )}
          {filters.page > 1 || data.hasNextPage ? (
            <nav aria-label="Páginas de conversaciones" className="flex flex-wrap justify-between gap-2 border-t border-slate-200 p-3">
              {filters.page > 1 ? (
                <Link className={buttonVariants({ variant: "secondary", size: "sm" })} href={href({ page: filters.page - 1 })} prefetch={false}>
                  <ChevronLeft aria-hidden className="size-4" /> Anterior
                </Link>
              ) : <span />}
              {data.hasNextPage && filters.page < 10_000 ? (
                <Link className={buttonVariants({ variant: "secondary", size: "sm" })} href={href({ page: filters.page + 1 })} prefetch={false}>
                  Siguiente <ChevronRight aria-hidden className="size-4" />
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Card>

        <Card className="min-w-0 overflow-hidden">
          {thread ? (
            <>
              <header className="space-y-3 border-b border-slate-200 p-4">
                <Link className={buttonVariants({ className: "lg:hidden", variant: "secondary", size: "sm" })} href={href()} prefetch={false}>
                  <ChevronLeft aria-hidden className="size-4" /> Conversaciones
                </Link>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">{thread.kind === "Lead" ? "Lead" : "Cliente"}</p>
                    <h3 className="break-words text-lg font-semibold text-slate-900">{thread.contact}</h3>
                    <p className="break-words text-sm text-slate-600">{thread.advisor} · {thread.branch} · {thread.line}</p>
                  </div>
                  <Badge tone="gray">Solo lectura</Badge>
                </div>
                <form action={path}>
                  {filters.branch ? <input type="hidden" name="sucursal" value={filters.branch} /> : null}
                  {filters.search ? <input type="hidden" name="buscar" value={filters.search} /> : null}
                  {filters.page > 1 ? <input type="hidden" name="pagina" value={filters.page} /> : null}
                  <input type="hidden" name="conversacion" value={thread.anchorId} />
                  <Button variant="secondary" size="sm" type="submit">
                    <RefreshCw aria-hidden className="size-3.5" /> Actualizar mensajes
                  </Button>
                </form>
              </header>
              <div className="space-y-4 bg-slate-50 p-4">
                {thread.hasOlder && filters.messagePage < 10_000 ? (
                  <Link
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                    href={href({ thread: thread.anchorId, messagePage: filters.messagePage + 1 })}
                    prefetch={false}
                  >
                    Mensajes anteriores
                  </Link>
                ) : null}
                {thread.messages.length ? (
                  <ol aria-label="Mensajes de WhatsApp" className="flex flex-col gap-3">
                    {thread.messages.map((message) => {
                      const outgoing = message.direction === "SALIENTE";
                      const sender = outgoing
                        ? message.sender ?? (message.origin === "APP" ? "App de WhatsApp" : "CRM")
                        : thread.contact;
                      const body = message.body ?? message.template ?? (message.mediaType ? "Archivo adjunto" : "Mensaje sin texto");
                      return (
                        <li key={message.id} className={cn(
                          "max-w-[90%] rounded-xl border border-slate-200 bg-sb-surface px-3 py-2 shadow-sm",
                          outgoing ? "self-end border-emerald-500/30" : "self-start",
                        )}>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            <strong className="break-words font-medium text-slate-700">{sender}</strong>
                            <time dateTime={message.sentAt.toISOString()}>{dateFormat.format(message.sentAt)}</time>
                            {outgoing ? <span>{whatsAppMessageStatusLabels[message.status]}</span> : null}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-900">{body}</p>
                        </li>
                      );
                    })}
                  </ol>
                ) : <p className="text-sm text-slate-500">No hay más mensajes en esta página.</p>}
                {filters.messagePage > 1 ? (
                  <Link
                    className={buttonVariants({ variant: "secondary", size: "sm" })}
                    href={href({ thread: thread.anchorId, messagePage: filters.messagePage - 1 })}
                    prefetch={false}
                  >
                    Mensajes más recientes
                  </Link>
                ) : null}
              </div>
            </>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={MessageCircle}
                title={filters.thread ? "Conversación no disponible" : "Selecciona una conversación"}
                description={filters.thread ? "Puedes abrir otra conversación desde la lista." : "Aquí aparecerá el historial de WhatsApp."}
              />
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
