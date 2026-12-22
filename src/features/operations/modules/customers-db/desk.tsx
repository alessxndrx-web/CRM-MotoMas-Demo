import type { Activity, CustomerFile } from "@prisma/client";
import { ArrowUpRight, CalendarPlus, ChevronDown, FolderOpen, Mail, MapPin, MessageCircle, Pencil } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { branchLines } from "@/server/whatsapp/lines";
import { requireAuth } from "@/server/auth/context";
import { getPrisma } from "@/server/db/prisma";
import { canOperateCrm, getCrmScopeForUser } from "@/server/auth/access";
import { customerScopeFilter } from "@/server/crm/queries";
import { DealForm } from "@/features/operations/modules/customers-db/deal-form";
import { authoredLeadMessages, personalActivity, personalFile } from "@/server/crm/scope";
import {
  checkWhatsAppCredentials,
  canFetchMedia,
} from "@/server/whatsapp/client";
import { WHATSAPP_APPROVED_TEMPLATES } from "@/server/whatsapp/shared";
import { DeskForm, NewCustomerFileButton } from "@/features/operations/modules/customers-db/desk-form";
import { WhatsAppIntakeForm } from "@/features/operations/modules/customers-db/whatsapp-intake-form";
import { whatsappIntakeEnabled } from "@/server/crm/whatsapp-intake/model";
import { canUseWhatsAppIntake } from "@/server/crm/whatsapp-intake/service";

const date = (d: Date) =>
  d.toLocaleString("es-NI", { timeZone: "America/Managua", dateStyle: "medium", timeStyle: "short" });
const options = (items: string[]) =>
  items.map((x) => <option key={x}>{x}</option>);
const card = "min-w-0 rounded-xl border border-sb-border bg-sb-surface p-4 shadow-sm sm:p-5";
const disclosure = "sb-focus inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md px-1 py-2 text-sm font-semibold text-sb-accent hover:underline [&::-webkit-details-marker]:hidden";

function suggestedFollowUp(now: Date) {
  const nextHour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Managua", dateStyle: "short", timeStyle: "short", hourCycle: "h23",
  }).format(nextHour).replace(" ", "T");
}

export async function Desk({ id, line, now, newFile }: {
  id: string;
  line?: string;
  now: Date;
  newFile?: { branchCode: string; motorcycleInterest: string | null };
}) {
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
          ...(crmScope.level === "personal" ? personalFile(crmScope) : {}),
          branchId: location.branchId,
          status: { in: ["ABIERTO", "EN_PROCESO"] },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
      whatsappMessages: {
        where: selected
          ? { businessNumberId: selected.id, ...authoredLeadMessages(crmScope) }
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
  const form = { id, version: c.updatedAt.toISOString() };
  const own = c.deskOwnerId === s.uid;
  const names = new Map(team.map((u) => [u.id, u.name]));
  const files = c.customerFiles;
  const currentFile = files[0];
  const followUps = c.activities.slice(0, 3);
  const remainingFollowUps = c.activities.slice(3);
  const canSend = selected && !checkWhatsAppCredentials(selected.id);
  const canManageConversation = sup || own || !c.deskOwnerId;
  const chatState = c.deskClosed
    ? "Finalizada"
    : names.get(c.deskOwnerId ?? "") ?? (c.deskOwnerId ? "Asignada" : "Libre");
  const priority = (
    <label>
      Prioridad
      <select name="priority" defaultValue={c.deskPriority}>
        {options(["BAJA", "MEDIA", "ALTA"])}
      </select>
    </label>
  );

  return (
    <div className="grid items-start gap-4 text-sm text-sb-text xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <div className="grid min-w-0 gap-4">
        <section className={card}>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <FolderOpen aria-hidden className="size-5 text-sb-accent" /> Atención comercial
          </h2>
          {currentFile ? (
            <div className="mt-3 space-y-2">
              <CaseSummary file={currentFile} form={form} editor={names.get(currentFile.commercialEditorId ?? "")} />
              {files.length > 1 && (
                <details className="group border-t border-sb-border pt-1">
                  <summary className={disclosure}>
                    Otros expedientes activos ({files.length - 1})
                    <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
                  </summary>
                  <div className="mt-1 divide-y divide-sb-border">
                    {files.slice(1).map((file) => (
                      <CaseSummary key={file.id} file={file} form={form} editor={names.get(file.commercialEditorId ?? "")} />
                    ))}
                  </div>
                </details>
              )}
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sb-text-muted">Sin expediente activo en esta sucursal.</p>
              {newFile && <NewCustomerFileButton customerId={id} {...newFile} />}
            </div>
          )}
        </section>
        <section className={card}>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <CalendarPlus aria-hidden className="size-5 text-sb-accent" /> Seguimientos pendientes
          </h2>
          {followUps.length > 0 ? (
            <ul className="mt-2 divide-y divide-sb-border">
              {followUps.map((task) => <FollowUp key={task.id} task={task} form={form} now={now} />)}
            </ul>
          ) : <p className="my-3 text-sb-text-muted">Sin seguimientos pendientes.</p>}
          {remainingFollowUps.length > 0 && (
            <details className="group border-t border-sb-border">
              <summary className={disclosure}>
                Más seguimientos ({remainingFollowUps.length})
                <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
              </summary>
              <ul className="divide-y divide-sb-border">
                {remainingFollowUps.map((task) => <FollowUp key={task.id} task={task} form={form} now={now} />)}
              </ul>
            </details>
          )}
          <details className="group rounded-lg border border-sb-border bg-sb-surface-muted px-3 py-1">
            <summary className={disclosure}>
              <CalendarPlus aria-hidden className="size-4" /> Agendar seguimiento
            </summary>
            <DeskForm {...form} kind="task" label="Agendar" fieldsClassName="sm:grid-cols-2">
              <label className="font-medium">
                Compromiso
                <input name="text" placeholder="Ej. Confirmar disponibilidad" required maxLength={1000} />
              </label>
              <label className="font-medium">
                Fecha y hora de Nicaragua
                <input name="when" type="datetime-local" defaultValue={suggestedFollowUp(now)} required />
              </label>
              <details className="sm:col-span-2">
                <summary className="sb-focus cursor-pointer rounded-md text-sb-text-muted">
                  Responsable y prioridad
                </summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label>
                    Responsable
                    <select name="owner" defaultValue="me">
                      <option value="me">Yo</option>
                      {c.assignedSellerId && c.assignedSellerId !== s.uid && <option value="seller">Vendedor asignado</option>}
                    </select>
                  </label>
                  {priority}
                </div>
              </details>
            </DeskForm>
          </details>
        </section>
      </div>

      <div className="grid min-w-0 gap-4">
        <section className={card}>
          <h2 className="text-base font-semibold">Contacto</h2>
          {(c.email || c.address) && <div className="mt-2 grid gap-1.5 text-sb-text-secondary">
            {c.email && <a className="sb-focus flex min-w-0 items-center gap-2 rounded-md hover:underline" href={`mailto:${c.email}`}>
              <Mail aria-hidden className="size-4 shrink-0 text-sb-text-muted" />
              <span className="break-all">{c.email}</span>
            </a>}
            {c.address && <p className="flex items-start gap-2 break-words">
              <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-sb-text-muted" /> <span className="min-w-0">{c.address}</span>
            </p>}
          </div>}
          <details className="mt-1">
            <summary className={disclosure}><Pencil aria-hidden className="size-4" /> Editar datos del cliente</summary>
            <DeskForm {...form} kind="profile" label="Guardar perfil" fieldsClassName="sm:grid-cols-2">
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
              {c.foreignId ? <p>Documento extranjero registrado</p> : (
                <label>
                  Cédula
                  <input name="cedula" placeholder="XXX-XXXXXX-XXXXL" defaultValue={c.cedula ?? ""} readOnly={!!c.cedula} />
                </label>
              )}
              <label>
                Correo
                <input name="email" type="email" autoComplete="email" defaultValue={c.email ?? ""} />
              </label>
              <label className="sm:col-span-2">
                Dirección
                <input name="address" autoComplete="street-address" defaultValue={c.address ?? ""} />
              </label>
            </DeskForm>
          </details>
        </section>

        <section id="chat" className={cn(card, "scroll-mt-24 space-y-3")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <MessageCircle aria-hidden className="size-5 text-sb-accent" /> WhatsApp Business
            </h2>
            <Badge tone={own && !c.deskClosed ? "blue" : "slate"}>{chatState}</Badge>
          </div>
          {lines.length > 1 && (
            <nav aria-label="Línea empresarial" className="flex flex-wrap gap-2">
              {lines.map((item) => (
                <Link
                  key={item.id}
                  href={{ query: { line: item.id }, hash: "chat" }}
                  aria-current={item.id === selected?.id ? "page" : undefined}
                  className="sb-focus rounded-lg border border-sb-border px-3 py-2 aria-[current=page]:border-sb-accent aria-[current=page]:font-semibold"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
          {c.whatsappMessages.length > 0 && (
            <div className="max-h-72 space-y-2 overflow-auto" aria-label="Últimos mensajes">
              {c.whatsappMessages.map((message) => (
                <article key={message.id} className={message.direction === "ENTRANTE"
                  ? "mr-4 rounded-lg bg-sb-surface-muted p-3"
                  : "ml-4 rounded-lg border border-sb-border p-3"}>
                  <small className="text-sb-text-muted">
                    {date(message.createdAt)} · {message.origin === "APP"
                      ? "Aplicación móvil"
                      : names.get(message.senderId ?? "") ?? message.origin ?? message.direction} · {message.status}
                  </small>
                  <p className="whitespace-pre-wrap break-words">
                    {message.body ?? message.templateName ?? message.mediaType ?? "Contenido no textual"}
                  </p>
                  {message.mediaId && selected && canFetchMedia(selected.id) && (
                    <a className="underline" href={"/api/crm/adjuntos/" + message.id}>Descargar adjunto · máximo 5 MB</a>
                  )}
                </article>
              ))}
            </div>
          )}
          {intakeMessage && <WhatsAppIntakeForm key={intakeMessage.id} messageId={intakeMessage.id} />}
          {!canSend ? (
            <p className="rounded-lg bg-sb-surface-muted px-3 py-2.5 text-sb-text-secondary">Envío por WhatsApp no disponible.</p>
          ) : own && !c.deskClosed ? (
            <DeskForm
              {...form}
              key={selected.id}
              chat={{ phone: c.phone, version: c.deskVersion, line: selected.id }}
              kind="send"
              label="Enviar por WhatsApp"
            >
              <label>
                Mensaje al cliente
                <textarea name="body" rows={2} />
              </label>
              <details>
                <summary className="sb-focus cursor-pointer rounded-md text-sb-text-muted">Usar plantilla</summary>
                <label className="mt-2">
                  Plantilla de WhatsApp
                  <select name="template">
                    <option value="">Texto libre</option>
                    {options(Object.keys(WHATSAPP_APPROVED_TEMPLATES))}
                  </select>
                </label>
              </details>
            </DeskForm>
          ) : !c.deskOwnerId && !c.deskClosed ? (
            <DeskForm {...form} kind="owner" label="Tomar conversación">
              <input type="hidden" name="owner" value={s.uid} />
              <input type="hidden" name="priority" value={c.deskPriority} />
            </DeskForm>
          ) : (
            <p className="text-sb-text-muted">{c.deskClosed ? "Conversación finalizada." : "Puede responder el responsable de la atención."}</p>
          )}
          {canManageConversation && (
            <details className="border-t border-sb-border pt-1">
              <summary className={disclosure}>Gestionar conversación</summary>
              <DeskForm {...form} kind="owner" label="Actualizar atención">
                {priority}
                <label>
                  Atención
                  <select name="owner" defaultValue={c.deskOwnerId ?? s.uid}>
                    <option value="">Sin asignar</option>
                    {team.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
                  </select>
                </label>
                <label className="!flex items-center gap-2">
                  <input type="checkbox" name="closed" defaultChecked={c.deskClosed} /> Finalizada
                </label>
              </DeskForm>
            </details>
          )}
          {(c.deskReviews.length > 0 || (sup && c.deskOwnerId)) && (
            <details className="border-t border-sb-border pt-1">
              <summary className={disclosure}>Notas internas</summary>
              <ul className="grid gap-2 text-sb-text-secondary">
                {c.deskReviews.map((review) => <li key={review.id}>
                  {date(review.createdAt)} · {names.get(review.authorId) ?? "Supervisión"} · {review.kind} · {review.body}
                </li>)}
              </ul>
              {sup && c.deskOwnerId && (
                <DeskForm {...form} kind="review" label="Guardar nota interna">
                  <label>
                    Categoría
                    <select name="type">{options(["Recomendación", "Queja", "Evaluación"])}</select>
                  </label>
                  <label>
                    Nota privada
                    <textarea name="text" required rows={2} />
                  </label>
                </DeskForm>
              )}
            </details>
          )}
        </section>

        {history.length > 0 && <details className="rounded-xl border border-sb-border bg-sb-surface px-4 py-1">
          <summary className={disclosure}>Cambios en la ficha</summary>
          <ul className="divide-y divide-sb-border pb-2 text-sb-text-secondary">
            {history.map((event) => (
              <li className="py-2" key={event.id}>
                <p>{historyLabels[event.action] ?? event.action}</p>
                <small className="text-sb-text-muted">{date(event.createdAt)} · {event.actor?.name ?? "Sistema"}</small>
              </li>
            ))}
          </ul>
        </details>}
      </div>
    </div>
  );
}

const historyLabels: Record<string, string> = {
  DESK_OWNER: "Atención actualizada",
  DESK_DEAL: "Negociación actualizada",
  CUSTOMER_REGISTERED: "Cliente registrado",
  CUSTOMER_ASSIGNED: "Cartera actualizada",
  DESK_PROFILE: "Datos de contacto actualizados",
  PORTFOLIO_MOVED: "Cartera trasladada",
};

type FormContext = { id: string; version: string };

function CaseSummary({ file, form, editor }: { file: CustomerFile; form: FormContext; editor?: string }) {
  return (
    <article className="space-y-1 py-2">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold">{file.motorcycleInterest || "Expediente comercial"}</h3>
          <p className="break-all font-mono text-xs text-sb-text-muted">{file.fileNumber}</p>
        </div>
        <Badge tone="blue">{file.commercialStage}</Badge>
      </div>
      <p className="text-sb-text-secondary">{file.lender || "Financiamiento por definir"}</p>
      <div className="pt-1">
        <Link href={`/panel/expedientes?expediente=${file.id}`} className={buttonVariants({ size: "sm" })}>
          Abrir expediente <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      </div>
      <details>
        <summary className={disclosure}><Pencil aria-hidden className="size-4" /> Editar negociación</summary>
        <div className="rounded-lg border border-sb-border bg-sb-surface-muted px-3 py-2">
          <p className="text-xs text-sb-text-muted">{date(file.updatedAt)} · {editor ?? "Equipo comercial"}</p>
          <DealForm customerId={form.id} customerVersion={form.version} file={{ ...file, updatedAt: file.updatedAt.toISOString() }} />
        </div>
      </details>
    </article>
  );
}

function FollowUp({ task, form, now }: { task: Activity; form: FormContext; now: Date }) {
  const overdue = task.scheduledAt && task.scheduledAt < now;
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <p className="break-words font-medium">{task.description || "Seguimiento"}</p>
          <p className="text-xs text-sb-text-muted">{task.scheduledAt ? date(task.scheduledAt) : "Sin fecha"}</p>
        </div>
        {overdue && <Badge tone="amber" dot>Vencido</Badge>}
      </div>
      <details>
        <summary className={disclosure}>Registrar resultado</summary>
        <DeskForm {...form} kind="finish" label="Completar seguimiento">
          <input name="task" type="hidden" value={task.id} />
          <input type="hidden" name="taskVersion" value={task.updatedAt.toISOString()} />
          <label>
            Resultado
            <textarea name="result" required rows={2} maxLength={1000} />
          </label>
        </DeskForm>
      </details>
    </li>
  );
}
