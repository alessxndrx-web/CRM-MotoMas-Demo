import Link from "next/link";
import { branchLines } from "@/server/whatsapp/lines";
import { requireAuth } from "@/server/auth/context";
import { getPrisma } from "@/server/db/prisma";
import { canOperateCrm, getCrmScopeForUser } from "@/server/auth/access";
import { customerScopeFilter } from "@/server/crm/queries";
import { DealForm } from "@/features/operations/modules/customers-db/deal-form";
import { personalActivity, personalFile } from "@/server/crm/scope";
import {
  checkWhatsAppCredentials,
  canFetchMedia,
} from "@/server/whatsapp/client";
import { WHATSAPP_APPROVED_TEMPLATES } from "@/server/whatsapp/shared";
import { DeskForm } from "@/features/operations/modules/customers-db/desk-form";
import { WhatsAppIntakeForm } from "@/features/operations/modules/customers-db/whatsapp-intake-form";
import { whatsappIntakeEnabled } from "@/server/crm/whatsapp-intake/model";
import { canUseWhatsAppIntake } from "@/server/crm/whatsapp-intake/service";

const date = (d: Date) =>
  d.toLocaleString("es-NI", { timeZone: "America/Managua" });
const options = (items: string[]) =>
  items.map((x) => <option key={x}>{x}</option>);
export async function Desk({ id, line }: { id: string; line?: string }) {
  const s = await requireAuth();
  if (!canOperateCrm(s.roleEnum)) return null;
  const crmScope = getCrmScopeForUser(s.roleEnum, s.branchId, s.uid);
  const scope = await customerScopeFilter(crmScope);
  if (!scope) return null;
  const db = getPrisma();
  const sup = ["ADMIN", "GERENTE"].includes(s.roleEnum);
  const location = await db.customer.findFirst({
    where: { AND: [scope, { id, archivedAt: null }] },
    select: { branchId: true },
  });
  if (!location) return null;
  const lines = await branchLines(location.branchId);
  const selected = lines.find((l) => l.id === line) ?? lines[0];
  const c = await db.customer.findFirst({
    where: {
      AND: [scope, { id, branchId: location.branchId, archivedAt: null }],
    },
    include: {
      activities: {
        where: {
          branchId: location.branchId,
          status: "PENDIENTE",
          type: "SEGUIMIENTO",
          ...(sup ? {} : { userId: s.uid }),
          ...(crmScope.level === "personal" ? { AND: [personalActivity(crmScope)] } : {}),
        },
        orderBy: { scheduledAt: "asc" },
        take: 10,
      },
      customerFiles: {
        where: {
          ...(s.roleEnum === "VENDEDOR" && crmScope.level === "personal" ? personalFile(crmScope) : {}),
          branchId: location.branchId,
          status: { in: ["ABIERTO", "EN_PROCESO"] },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      whatsappMessages: {
        where: selected
          ? { businessNumberId: selected.id }
          : { id: { in: [] } },
        orderBy: { createdAt: "desc" },
        take: 60,
      },
      deskReviews: {
        where: sup ? {} : { operatorId: s.uid },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });
  if (!c) return null;
  const intakeMessage = whatsappIntakeEnabled() && canUseWhatsAppIntake(s) && c.assignedSellerId && (!c.email || !c.address)
    ? c.whatsappMessages.find((message) => message.direction === "ENTRANTE" && message.body?.trim())
    : null;
  const team = await db.user.findMany({
    where: {
      isActive: true,
      OR: [
        { id: s.uid },
        {
          role: "CALL_CENTER",
          commercialBranches: { some: { id: c.branchId } },
        },
        {
          branchId: c.branchId,
          role: { in: ["VENDEDOR", "GERENTE", "LIDER_VENTAS"] },
        },
      ],
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const history = await db.userAuditLog.findMany({
    where: {
      targetId: id,
      targetType: "Customer",
      action: {
        in: [
          "DESK_OWNER",
          "DESK_DEAL",
          "CUSTOMER_REGISTERED",
          "CUSTOMER_ASSIGNED",
          "DESK_PROFILE",
          "PORTFOLIO_MOVED",
        ],
      },
    },
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  if (sup && c.whatsappMessages.length)
    await db.userAuditLog.create({
      data: {
        actorUserId: s.uid,
        action: "CONVERSATION_VIEWED",
        targetType: "Customer",
        targetId: id,
      },
    });
  const props = { id, version: c.updatedAt.toISOString() };
  const own = c.deskOwnerId === s.uid;
  const names = new Map(team.map((u) => [u.id, u.name]));
  const priority = (
    <label>
      Prioridad
      <select name="priority" defaultValue={c.deskPriority}>
        {options(["BAJA", "MEDIA", "ALTA"])}
      </select>
    </label>
  );
  return (
    <div className="grid items-start gap-5 text-sm xl:grid-cols-2">
      <div className="grid min-w-0 gap-3 rounded-xl border border-sb-border bg-sb-surface p-5 shadow-sm [&_summary]:cursor-pointer [&_summary]:rounded-lg [&_summary]:bg-sb-surface-muted [&_summary]:px-3 [&_summary]:py-2.5 [&_summary]:font-semibold">
        <h2 className="border-b border-sb-border pb-3 text-lg font-semibold tracking-tight">Atención comercial</h2>
        <details>
          <summary>{s.roleEnum === "VENDEDOR" ? "Editar datos del cliente" : "Contacto e identificación"}</summary>
          <DeskForm {...props} kind="profile" label="Guardar perfil">
            {s.roleEnum === "VENDEDOR" && <>
              <label>
                Nombre completo
                <input name="name" autoComplete="name" defaultValue={c.name} maxLength={160} required />
              </label>
              <label>
                Teléfono
                <input name="phone" type="tel" autoComplete="tel" defaultValue={c.phone} maxLength={30} required />
              </label>
            </>}
            {c.foreignId ? (
              <p>Documento extranjero registrado</p>
            ) : (
              <label>
                Cédula
                <input
                  name="cedula"
                  placeholder="XXX-XXXXXX-XXXXL"
                  defaultValue={c.cedula ?? ""}
                  readOnly={!!c.cedula}
                />
              </label>
            )}
            <label>
              Correo
              <input name="email" type="email" defaultValue={c.email ?? ""} />
            </label>
            <label>
              Dirección
              <input name="address" defaultValue={c.address ?? ""} />
            </label>
          </DeskForm>
        </details>
        {c.customerFiles
          .filter((f) => f.branchId === c.branchId)
          .map((f) => (
            <details key={f.id}>
              <summary>
                {f.fileNumber} · {f.commercialStage} ·{" "}
                {f.lender || "Financiamiento sin indicar"}
              </summary>
              <p>
                {date(f.updatedAt)} ·{" "}
                {names.get(f.commercialEditorId ?? "") ?? "Equipo comercial"}
              </p>
              <DealForm customerId={id} customerVersion={props.version} file={{ ...f, updatedAt: f.updatedAt.toISOString() }} />
            </details>
          ))}
        {c.activities.map((a) => (
          <details key={a.id}>
            <summary>
              {a.scheduledAt ? date(a.scheduledAt) : "Sin fecha"} ·{" "}
              {a.description || "Seguimiento"}
            </summary>
            <DeskForm {...props} kind="finish" label="Completar seguimiento">
              <input name="task" type="hidden" value={a.id} />
              <input
                type="hidden"
                name="taskVersion"
                value={a.updatedAt.toISOString()}
              />
              <label>
                Resultado
                <textarea required name="result" />
              </label>
            </DeskForm>
          </details>
        ))}
        <details>
          <summary>Programar seguimiento</summary>
          <DeskForm {...props} kind="task" label="Agendar">
            <label>
              Fecha y hora de Nicaragua
              <input name="when" type="datetime-local" required />
            </label>
            <label>
              Responsable
              <select name="owner">
                <option value="me">Yo</option>
                {c.assignedSellerId && (
                  <option value="seller">Vendedor asignado</option>
                )}
              </select>
            </label>
            {priority}
            <label>
              Compromiso
              <input name="text" required />
            </label>
          </DeskForm>
        </details>
        <details>
          <summary>Historial comercial</summary>
          {history.map((h) => (
            <p key={h.id}>
              {date(h.createdAt)} · {h.actor?.name ?? "Sistema"} · {h.action}
            </p>
          ))}
        </details>
      </div>
      <section id="chat" className="min-w-0 space-y-3 rounded-xl border border-sb-border bg-sb-surface p-5 shadow-sm">
        <h2 className="border-b border-sb-border pb-3 text-lg font-semibold tracking-tight">
          WhatsApp Business ·{" "}
          {c.deskClosed
            ? "Finalizada"
            : (names.get(c.deskOwnerId ?? "") ??
              (c.deskOwnerId ? "Asignada" : "Libre"))}
        </h2>
        <nav aria-label="Línea empresarial" className="flex flex-wrap gap-2">
          {lines.map((l) => (
            <Link
              key={l.id}
              href={"?line=" + l.id + "#chat"}
              aria-current={l.id === selected?.id ? "page" : undefined}
              className="rounded border px-3 py-2 aria-[current=page]:font-bold"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        {intakeMessage && <WhatsAppIntakeForm key={intakeMessage.id} messageId={intakeMessage.id} />}
        <details>
          <summary className="cursor-pointer">Responsable y prioridad</summary>
          <DeskForm {...props} kind="owner" label="Actualizar atención">
            {priority}
            <label>
              Atención
              <select name="owner" defaultValue={c.deskOwnerId ?? s.uid}>
                <option value="">Sin asignar</option>
                {team.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Finalizada
              <input
                type="checkbox"
                name="closed"
                defaultChecked={c.deskClosed}
              />
            </label>
          </DeskForm>
        </details>
        <div
          className="max-h-80 space-y-2 overflow-auto"
          aria-label="Últimos mensajes"
        >
          {!c.whatsappMessages.length && <p>Sin mensajes vinculados.</p>}
          {c.whatsappMessages.map((m) => (
            <article
              key={m.id}
              className={
                m.direction === "ENTRANTE"
                  ? "mr-6 rounded-xl border border-sb-border bg-sb-surface-muted p-3"
                  : "ml-6 rounded-xl border border-teal-500/60 bg-sb-surface p-3"
              }
            >
              <small className="text-sb-text-muted">
                {date(m.createdAt)} ·{" "}
                {m.origin === "APP"
                  ? "Aplicación móvil"
                  : (names.get(m.senderId ?? "") ??
                    m.origin ??
                    m.direction)}{" "}
                · {m.status}
              </small>
              <p className="whitespace-pre-wrap break-words">
                {m.body ??
                  m.templateName ??
                  m.mediaType ??
                  "Contenido no textual"}
              </p>
              {m.mediaId && selected && canFetchMedia(selected.id) && (
                <a className="underline" href={"/api/crm/adjuntos/" + m.id}>
                  Descargar adjunto · máximo 5 MB
                </a>
              )}
            </article>
          ))}
        </div>
        {!selected || checkWhatsAppCredentials(selected.id) ? (
          <p>Envío deshabilitado. Conexión empresarial pendiente.</p>
        ) : own && !c.deskClosed ? (
          <DeskForm
            {...props}
            key={selected.id}
            chat={{ phone: c.phone, version: c.deskVersion, line: selected.id }}
            kind="send"
            label="Enviar por WhatsApp"
          >
            <label>
              Mensaje al cliente
              <textarea name="body" />
            </label>
            <label>
              Usar plantilla en lugar del texto
              <select name="template">
                <option value="">Texto libre</option>
                {options(Object.keys(WHATSAPP_APPROVED_TEMPLATES))}
              </select>
            </label>
          </DeskForm>
        ) : (
          <p>Solo responde el responsable de una atención abierta.</p>
        )}
        {(sup || c.deskReviews.length > 0) && (
          <aside className="rounded-lg border border-amber-500 p-3">
            <strong>Supervisión privada · no se envía al cliente</strong>
            {c.deskReviews.map((r) => (
              <p key={r.id}>
                {date(r.createdAt)} · {names.get(r.authorId) ?? "Supervisión"} ·{" "}
                {r.kind} · {r.body}
              </p>
            ))}
            {sup && c.deskOwnerId && (
              <DeskForm {...props} kind="review" label="Guardar nota interna">
                <label>
                  Categoría
                  <select name="type">
                    {options(["Recomendación", "Queja", "Evaluación"])}
                  </select>
                </label>
                <label>
                  Nota privada
                  <textarea name="text" required />
                </label>
              </DeskForm>
            )}
          </aside>
        )}
      </section>
    </div>
  );
}
