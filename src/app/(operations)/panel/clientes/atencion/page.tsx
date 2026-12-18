import { activeLines } from "@/server/whatsapp/lines";
import { attentionStats } from "@/server/whatsapp/metrics";
import Link from "next/link";
import { requireAuth } from "@/server/auth/context";
import { canOperateCrm, getCrmScopeForUser } from "@/server/auth/access";
import { customerScopeFilter, leadListWhere } from "@/server/crm/queries";
import { switchBranch } from "@/server/crm/desk";
import { getPrisma } from "@/server/db/prisma";
import { notFound } from "next/navigation";
import { Intake } from "./intake";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    filter?: string;
    p?: string;
    line?: string;
    operator?: string;
  }>;
}) {
  const s = await requireAuth();
  if (!canOperateCrm(s.roleEnum)) notFound();
  const cc = s.roleEnum === "CALL_CENTER",
    admin = s.roleEnum === "ADMIN";
  const db = getPrisma();
  const scope = getCrmScopeForUser(s.roleEnum, s.branchId, s.uid);
  const filter = await customerScopeFilter(scope);
  const params = await searchParams;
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
  if (!filter)
    return (
      <p>
        Sin sede habilitada. Administración debe conceder acceso en Equipo y
        traslados.
      </p>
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
  const now = new Date();
  const midnight = new Date(now.getTime() - 6 * 3600000);
  midnight.setUTCHours(6, 0, 0, 0);
  const end = new Date(+midnight + 86400000);
  const [stats, today, rows, contacts, unknown, overdue, mine] =
    await Promise.all([
      supervisor ? attentionStats(line?.id) : null,
      db.activity.count({
        where: {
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
            ...(line ? [{ whatsappMessages: { some: lineFilter } }] : []),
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
                    ? { activities: { some: { status: "PENDIENTE" } } }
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
              ...lineFilter,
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
            where: { status: "PENDIENTE" },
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
            select: { id: true, name: true, motorcycleInterest: true },
          })
        : [],
      admin
        ? db.whatsAppMessage.findMany({
            where: {
              ...lineFilter,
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
  if (unknown.length)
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
      q,
      line: line?.id ?? "",
      operator: operator?.id ?? "",
      filter: tab,
      p: String(p),
    });
  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">
          {cc
            ? "Call Center"
            : admin || s.roleEnum === "GERENTE"
              ? "Supervisión comercial"
              : "Comunicaciones"}
        </h1>
        <p>
          {mine} atenciones a mi cargo · {today} compromisos pendientes de hoy ·{" "}
          {overdue} vencidos
        </p>
      </header>
      {stats && (
        <section className="rounded-xl border p-4">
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
          <small>
            Un hilo por cliente y línea. Desde la primera entrada del período
            hasta la primera respuesta humana enviada. Las notas de calidad
            incluyen todas las líneas. El filtro de responsable se aplica a la
            lista.
          </small>
        </section>
      )}
      {cc && (
        <form action={switchBranch}>
          <select
            aria-label="Sucursal comercial"
            name="branch"
            defaultValue={s.branchId}
          >
            {branches.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name}
              </option>
            ))}
          </select>{" "}
          <button>Cambiar sucursal</button>
        </form>
      )}
      <Link
        className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-white"
        href="/panel/clientes"
      >
        Clientes y registro
      </Link>
      <form className="flex flex-wrap gap-3">
        <input
          aria-label="Buscar"
          name="q"
          placeholder="Nombre o teléfono"
          defaultValue={q}
          className="rounded border p-2"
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
        <button>Filtrar</button>
      </form>
      {contacts.length > 0 && (
        <details open>
          <summary>Solicitudes pendientes · primeras {contacts.length}</summary>
          {contacts.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap justify-between border-b py-2"
            >
              {l.name} · {l.motorcycleInterest}
              <Intake lead={l.id} />
            </div>
          ))}
        </details>
      )}
      {unknown.length > 0 && (
        <details>
          <summary>Mensajes sin cliente · revisión administrativa</summary>
          {unknown.map((m) => (
            <div key={m.id} className="border-b py-3">
              {lines.find((l) => l.id === m.businessNumberId)?.label} ·{" "}
              {m.phone} · {m.body ?? "Archivo"}
              <Intake message={m} branches={branches} />
            </div>
          ))}
        </details>
      )}
      <div className="divide-y rounded-xl border">
        {!rows.length && <p className="p-5">Sin resultados.</p>}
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
              className="grid gap-2 p-4 text-sm hover:underline md:grid-cols-4"
            >
              <strong>{c.name}</strong>
              <span>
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
              <span>
                {c.deskOwnerId === s.uid
                  ? "Mía"
                  : c.deskOwnerId
                    ? "Asignada"
                    : "Libre"}{" "}
                · {c.deskPriority}
              </span>
              <span>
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
