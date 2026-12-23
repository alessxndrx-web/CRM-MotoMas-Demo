import { activeLines } from "@/server/whatsapp/lines";
import { attentionStats } from "@/server/whatsapp/metrics";
import Link from "next/link";
import { ArrowUpRight, CalendarClock, Clock3, MessagesSquare } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { WhatsAppIntakeForm } from "@/features/operations/modules/customers-db/whatsapp-intake-form";
import { requireAuth } from "@/server/auth/context";
import { canOperateCrm, getCrmScopeForUser } from "@/server/auth/access";
import { customerScopeFilter, leadListWhere } from "@/server/crm/queries";
import { authoredLeadMessages, personalActivity } from "@/server/crm/scope";
import { switchBranch } from "@/server/crm/desk";
import { getPrisma } from "@/server/db/prisma";
import { whatsappIntakeEnabled } from "@/server/crm/whatsapp-intake/model";
import { canUseWhatsAppIntake, getIntakeLineIds } from "@/server/crm/whatsapp-intake/service";
import { notFound } from "next/navigation";
import CallCenterHistory from "./history";
import { Intake } from "./intake";

const historyHref = "/panel/clientes/atencion";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    filter?: string;
    p?: string;
    line?: string;
    operator?: string;
    tipo?: string;
    vista?: string;
  }>;
}) {
  const s = await requireAuth();
  if (!canOperateCrm(s.roleEnum)) notFound();
  const cc = s.roleEnum === "CALL_CENTER",
    admin = s.roleEnum === "ADMIN";
  const params = await searchParams;
  if (cc && params.vista !== "atencion") return <CallCenterHistory session={s} params={params} />;

  const db = getPrisma();
  const scope = getCrmScopeForUser(s.roleEnum, s.branchId, s.uid);
  const filter = await customerScopeFilter(scope);
  const q = (params.q ?? "").trim().slice(0, 100);
  const page = Math.min(10000, Math.max(1, Math.floor(Number(params.p) || 1)));
  const tab = params.filter ?? "Todas";
  const branches =
    admin || cc
      ? await db.branch.findMany({
          where: {
            isActive: true,
            ...(cc ? { operators: { some: { id: s.uid } } } : {}),
          },
          select: { name: true, code: true },
        })
      : [];
  if (!filter || (cc && !branches.some(({ code }) => code === s.branchId)))
    return (
      <Card className="space-y-3 p-5">
        <p>Sin sede habilitada para gestionar atenciones.</p>
        {cc && <Link className="sb-focus font-semibold text-sb-accent underline" href={historyHref}>Ver mis registros</Link>}
      </Card>
    );
  const authorized = await activeLines();
  const here = admin
    ? null
    : await db.branch.findUnique({
        where: { code: s.branchId },
        select: { id: true },
      });
  const lines = authorized.filter(
    (l) => admin || !l.branchId || l.branchId === here?.id,
  );
  const line = lines.find((l) => l.id === params.line);
  const lineFilter = {
    businessNumberId: { in: line ? [line.id] : lines.map((l) => l.id) },
  };
  const intakeEnabled = whatsappIntakeEnabled() && canUseWhatsAppIntake(s);
  const intakeLines = intakeEnabled ? await getIntakeLineIds(db, s) : [];
  const unknownLines = admin ? lineFilter.businessNumberId.in : lineFilter.businessNumberId.in.filter((id) => intakeLines.includes(id));
  const supervisor = admin || s.roleEnum === "GERENTE";
  const operators = supervisor
    ? await db.user.findMany({
        where: {
          isActive: true,
          ...(admin
            ? {}
            : {
                OR: [
                  { branchId: here?.id ?? "none" },
                  { commercialBranches: { some: { id: here?.id ?? "none" } } },
                ],
              }),
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];
  const operator = operators.find((u) => u.id === params.operator);
  const leadScope = await leadListWhere(scope, { q });
  const callCenterActivity = scope.level === "personal" && scope.createdOnly ? personalActivity(scope) : {};
  const customerMessages = { AND: [lineFilter, authoredLeadMessages(scope)] };
  const now = new Date();
  const midnight = new Date(now.getTime() - 6 * 3600000);
  midnight.setUTCHours(6, 0, 0, 0);
  const end = new Date(+midnight + 86400000);
  const [stats, today, rows, contacts, unknown, overdue, mine] =
    await Promise.all([
      supervisor ? attentionStats(line?.id) : null,
      db.activity.count({
        where: {
          ...callCenterActivity,
          userId: s.uid,
          status: "PENDIENTE",
          scheduledAt: { gte: midnight, lt: end },
          customer: { is: { AND: [filter, { archivedAt: null }] } },
        },
      }),
      db.customer.findMany({
        where: {
          AND: [
            filter,
            ...(operator ? [{ deskOwnerId: operator.id }] : []),
            ...(line ? [{ whatsappMessages: { some: customerMessages } }] : []),
            {
              archivedAt: null,
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { phone: { contains: q } },
              ],
              ...(tab === "Mías"
                ? { deskOwnerId: s.uid }
                : tab === "Libres"
                  ? { deskOwnerId: null }
                  : tab === "Seguimiento"
                  ? { activities: { some: { ...callCenterActivity, status: "PENDIENTE" } } }
                    : tab === "Alta"
                      ? { deskPriority: "ALTA" }
                      : {}),
              ...(tab === "Todas" ? {} : { deskClosed: tab === "Finalizadas" }),
            },
          ],
        },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        take: 31,
        skip: (page - 1) * 30,
        select: {
          id: true,
          name: true,
          deskPriority: true,
          deskOwnerId: true,
          deskClosed: true,
          whatsappMessages: {
            where: {
              ...customerMessages,
              OR: [
                { direction: "ENTRANTE" },
                { origin: { in: ["CRM", "APP"] } },
              ],
            },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              direction: true,
              createdAt: true,
              businessNumberId: true,
              status: true,
            },
          },
          activities: {
            where: { ...callCenterActivity, status: "PENDIENTE" },
            orderBy: { scheduledAt: "asc" },
            take: 1,
            select: { scheduledAt: true },
          },
        },
      }),
      leadScope
        ? db.lead.findMany({
            where: {
              AND: [
                leadScope,
                { customerId: null, status: { not: "DESCARTADO" } },
              ],
            },
            orderBy: { createdAt: "asc" },
            take: 20,
            select: {
              id: true, name: true, motorcycleInterest: true, assignedSellerId: true,
              ...(intakeEnabled ? { whatsappMessages: {
                where: { ...lineFilter, direction: "ENTRANTE", body: { not: null } },
                orderBy: { createdAt: "desc" }, take: 1, select: { id: true },
              } } : {}),
            },
          })
        : [],
      unknownLines.length > 0
        ? db.whatsAppMessage.findMany({
            where: {
              businessNumberId: { in: unknownLines },
              direction: "ENTRANTE",
              customerId: null,
              leadId: null,
            },
            distinct: ["phone", "businessNumberId"],
            orderBy: { createdAt: "desc" },
            take: 15,
            select: {
              id: true,
              phone: true,
              body: true,
              businessNumberId: true,
            },
          })
        : [],
      db.activity.count({
        where: {
          userId: s.uid,
          status: "PENDIENTE",
          scheduledAt: { lt: now },
          ...callCenterActivity,
          customer: { is: { AND: [filter, { archivedAt: null }] } },
        },
      }),
      db.customer.count({
        where: {
          AND: [
            filter,
            { deskOwnerId: s.uid, deskClosed: false, archivedAt: null },
          ],
        },
      }),
    ]);
  if (admin && unknown.length)
    await db.userAuditLog.create({
      data: {
        actorUserId: s.uid,
        action: "UNKNOWN_QUEUE_VIEWED",
        targetType: "WhatsAppMessage",
        description: String(unknown.length),
      },
    });
  const link = (p: number) =>
    "?" +
    new URLSearchParams({
      ...(cc && { vista: "atencion" }),
      q,
      line: line?.id ?? "",
      operator: operator?.id ?? "",
      filter: tab,
      p: String(p),
    });
  return (
    <section className="space-y-5 text-sb-text">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">
          {cc
            ? "Call Center"
            : admin || s.roleEnum === "GERENTE"
              ? "Supervisión comercial"
              : "Comunicaciones"}
        </h1>
        <div className="flex flex-wrap gap-2">
          {cc && <Link className="sb-focus inline-flex items-center rounded-lg bg-sb-action px-3 py-2 text-sm font-semibold text-white hover:bg-sb-action-hover" href={historyHref}>Mis registros</Link>}
          <Link className="sb-focus inline-flex items-center gap-2 rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sm font-semibold hover:bg-sb-surface-muted" href="/panel/clientes">
            Clientes y registro <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </div>
      </header>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Atenciones a mi cargo", count: mine, Icon: MessagesSquare },
          { label: "Compromisos de hoy", count: today, Icon: CalendarClock },
          { label: "Compromisos vencidos", count: overdue, Icon: Clock3 },
        ].map(({ label, count, Icon }) => <Card key={label} className="flex items-center gap-3 border-sb-border px-4 py-3">
          <Icon className="size-5 text-sb-accent" aria-hidden />
          <div><dt className="text-sm text-sb-text-muted">{label}</dt><dd className="text-xl font-semibold tabular-nums">{count}</dd></div>
        </Card>)}
      </dl>
      {stats && (
        <section className="space-y-2 rounded-xl border border-sb-border bg-sb-surface p-4 text-sm shadow-sm">
          <h2 className="font-semibold">Supervisión · últimos 30 días</h2>
          <p>
            {stats.pending} hilos abiertos sin respuesta · {stats.answered} con
            respuesta · Primera respuesta media{" "}
            {stats.seconds === null
              ? "sin datos"
              : Math.floor(stats.seconds / 60) +
                " min " +
                (stats.seconds % 60) +
                " s"}
          </p>
          <p>
            {stats.complaints} quejas y {stats.evaluations} evaluaciones en el
            equipo
          </p>
          <small className="block text-sb-text-muted">
            Un hilo por cliente y línea. Desde la primera entrada del período
            hasta la primera respuesta humana enviada. Las notas de calidad
            incluyen todas las líneas. El filtro de responsable se aplica a la
            lista.
          </small>
        </section>
      )}
      {cc && (
        <form action={switchBranch} className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Sucursal comercial"
            name="branch"
            defaultValue={s.branchId}
            className="sb-focus rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sm"
          >
            {branches.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>{" "}
          <Button type="submit" variant="secondary">Cambiar sucursal</Button>
        </form>
      )}
      <form className="flex flex-wrap gap-3 rounded-xl border border-sb-border bg-sb-surface p-4 [&_select]:rounded-lg [&_select]:border [&_select]:border-sb-field [&_select]:bg-sb-surface [&_select]:px-2 [&_select]:py-2">
        {cc && <input type="hidden" name="vista" value="atencion" />}
        <input
          aria-label="Buscar"
          name="q"
          placeholder="Nombre o teléfono"
          defaultValue={q}
          className="sb-focus min-w-0 grow rounded-lg border border-sb-field bg-sb-surface px-3 py-2"
        />
        <select aria-label="Estado" name="filter" defaultValue={tab}>
          {[
            "Todas",
            "Mías",
            "Libres",
            "Alta",
            "Seguimiento",
            "Finalizadas",
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select aria-label="Línea" name="line" defaultValue={line?.id ?? ""}>
          <option value="">Todas las líneas</option>
          {lines.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        {supervisor && (
          <select
            aria-label="Responsable de atención"
            name="operator"
            defaultValue={operator?.id ?? ""}
          >
            <option value="">Todo el equipo</option>
            {operators.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        )}
        <Button type="submit">Filtrar</Button>
      </form>
      {contacts.length > 0 && (
        <details open className="rounded-xl border border-sb-border bg-sb-surface px-4 py-3 shadow-sm">
          <summary className="cursor-pointer font-semibold">{cc ? "Mis solicitudes pendientes" : "Solicitudes pendientes"} · {contacts.length}</summary>
          {contacts.map((l) => (
            <div
              key={l.id}
              className="grid gap-2 border-t border-sb-border py-3 first-of-type:mt-3"
            >
              <p className="text-sm"><strong>{l.name}</strong>{l.motorcycleInterest && <span className="text-sb-text-muted"> · {l.motorcycleInterest}</span>}</p>
              <Intake lead={l.id} />
              {intakeEnabled && l.assignedSellerId && l.whatsappMessages?.[0] && <WhatsAppIntakeForm messageId={l.whatsappMessages[0].id} />}
            </div>
          ))}
        </details>
      )}
      {unknown.length > 0 && (
        <details className="rounded-xl border border-sb-border bg-sb-surface px-4 py-3 shadow-sm">
          <summary className="cursor-pointer font-semibold">{admin ? "Mensajes sin cliente · revisión administrativa" : "Captaciones de mis líneas de WhatsApp"}</summary>
          {unknown.map((m) => (
            <div key={m.id} className="space-y-3 border-t border-sb-border py-3 first-of-type:mt-3">
              <div>
                <p className="font-medium">{m.phone} <span className="text-sm text-sb-text-muted">· {lines.find((l) => l.id === m.businessNumberId)?.label}</span></p>
                <p className="line-clamp-2 break-words text-sm text-sb-text-muted">{m.body ?? "Archivo"}</p>
              </div>
              {m.businessNumberId && intakeLines.includes(m.businessNumberId)
                ? <WhatsAppIntakeForm messageId={m.id} />
                : admin && <Intake message={m} branches={branches} />}
            </div>
          ))}
        </details>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {!rows.length && <Card className="border-sb-border p-5 text-sm text-sb-text-muted md:col-span-2 xl:col-span-3">Sin resultados.</Card>}
        {rows.slice(0, 30).map((c) => {
          const last = c.whatsappMessages[0],
            due = c.activities[0]?.scheduledAt;
          return (
            <Link
              key={c.id}
              href={
                "/panel/clientes/" +
                c.id +
                (last?.businessNumberId
                  ? "?line=" + last.businessNumberId
                  : "") +
                "#chat"
              }
              className="sb-focus group grid content-start gap-2 rounded-xl border border-sb-border bg-sb-surface p-4 text-sm shadow-sm transition-colors hover:border-sb-accent"
            >
              <strong className="flex min-w-0 items-start justify-between gap-2 text-base"><span className="break-words">{c.name}</span><ArrowUpRight className="size-4 shrink-0 text-sb-accent" aria-hidden /></strong>
              <span className="w-fit rounded-md bg-sb-surface-muted px-2 py-1 text-xs font-medium">
                {c.deskClosed
                  ? "Finalizada"
                  : last?.status === "FALLIDO"
                    ? "Envío fallido"
                    : last?.direction === "ENTRANTE"
                      ? "Sin responder"
                      : last
                        ? "Respondida"
                        : "Sin mensajes"}
              </span>
              <span className="text-sb-text-secondary">
                {c.deskOwnerId === s.uid
                  ? "Mía"
                  : c.deskOwnerId
                    ? "Asignada"
                    : "Libre"}{" "}
                · {c.deskPriority}
              </span>
              <span className={due && due < now ? "font-medium text-sb-text" : "text-sb-text-muted"}>
                {due
                  ? (due < now ? "Vencido · " : "") +
                    due.toLocaleString("es-NI", { timeZone: "America/Managua" })
                  : "Sin tarea"}
              </span>
            </Link>
          );
        })}
      </div>
      <div className="flex gap-4">
        {page > 1 && <Link href={link(page - 1)}>Anterior</Link>}Página {page}
        {rows.length > 30 && <Link href={link(page + 1)}>Siguiente</Link>}
      </div>
    </section>
  );
}
