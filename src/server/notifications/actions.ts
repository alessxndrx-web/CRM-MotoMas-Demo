"use server";

import { getCurrentUserSession } from "@/server/auth/context";
import { personalActivity, personalCustomer, personalLead } from "@/server/crm/scope";
import type {Prisma} from "@prisma/client"
import { canOperateActivities,getCrmScopeForUser } from "@/server/auth/access";
import { getPrisma, isDatabaseConfigured } from "@/server/db/prisma";
import {
  hrefForNotification,
  userNotificationKindLabels,
  type UserNotificationDTO,
  type UserNotificationKindValue,
} from "@/server/notifications/shared";

/**
 * Patch CRM-AUD2 — lo que la campana consulta.
 *
 * ## El aislamiento es estructural
 *
 * **Ninguna función de este archivo acepta un identificador de usuario.** Todas
 * resuelven el destinatario desde la sesión firmada. Por construcción no existe
 * el parámetro con el que un empleado pediría los avisos de otro, ni el que le
 * dejaría marcar como leído algo ajeno.
 *
 * ## La entrega es por consulta periódica, no por empuje
 *
 * Es la misma decisión, por la misma razón, que el portal del cliente: este
 * repositorio no tiene intermediario de mensajes, ni Redis, ni proceso
 * permanente, y su despliegue no garantiza una sola instancia. Un canal SSE
 * sostenido en la memoria de un proceso **no vería** el aviso escrito por otra
 * instancia — parecería tiempo real y fallaría justo cuando importa.
 *
 * La consulta lee PostgreSQL, que todas las instancias ven. **No es tiempo
 * real y no se llama así**: es un sondeo de 45 segundos.
 */

const POLL_LIMIT = 20;

export type MyNotificationsResult = {
  notifications: UserNotificationDTO[];
  unread: number;
};

export async function getMyNotificationsAction(): Promise<MyNotificationsResult> {
  const empty: MyNotificationsResult = { notifications: [], unread: 0 };
  if (!isDatabaseConfigured()) return empty;

  const session = await getCurrentUserSession();
  if (!session) return empty;

  const prisma = getPrisma();
  const scope=getCrmScopeForUser(session.roleEnum,session.branchId,session.uid)
  const author=scope.level==="personal"&&scope.createdOnly?scope.userId:undefined
  const branch={branch:{code:session.branchId}}
  const visible:Prisma.UserNotificationWhereInput=scope.level==="global"?{}:{
   AND:[
    {OR:[{customerId:null},{customer:{is:scope.level==="personal"?personalCustomer(scope):branch}},
      ...(author?[]:[{kind:"ACTIVIDAD_ASIGNADA" as const,customer:{is:{...branch,activities:{some:{...branch,userId:session.uid,status:"PENDIENTE" as const}}}}}])]},
    {OR:[{leadId:null},{lead:{is:scope.level==="personal"&&scope.createdOnly?personalLead(scope):{...branch,...scope.level==="personal"?{assignedSellerId:session.uid}:{}}}}]},
    {OR:[{reservationId:null},{reservation:{is:{...branch,sellerId:author}}}]},
    {OR:[{paymentRequestId:null},{paymentRequest:{is:{...branch,createdById:author}}}]}
   ]
  }
  const dueWhere = {
    ...scope.level==="personal"?personalActivity(scope):{},
    userId: session.uid,
    status: "PENDIENTE" as const,
    scheduledAt: { lte: new Date(Date.now() + 24*60*60*1000) },
    ...(["ADMIN"].includes(session.roleEnum) ? {} : { branch: { code: session.branchId } }),
  };
  const [rows, unread, dueActivities, dueCount] = await Promise.all([
    prisma.userNotification.findMany({
      where: { ...visible,userId: session.uid },
      // El código de seguimiento se pide prestado al lead para derivar el
      // enlace: el aviso no duplica el dato de negocio.
      include: { lead: { select: { trackingCode: true } } },
      orderBy: { createdAt: "desc" },
      take: POLL_LIMIT,
    }),
    prisma.userNotification.count({
      where: { ...visible,userId: session.uid, readAt: null },
    }),
    canOperateActivities(session.roleEnum) ? prisma.activity.findMany({where:dueWhere,select:{id:true,description:true,scheduledAt:true,customer:{select:{name:true}},lead:{select:{name:true}}},orderBy:{scheduledAt:"asc"},take:10}) : Promise.resolve([]),
    canOperateActivities(session.roleEnum) ? prisma.activity.count({where:dueWhere}) : Promise.resolve(0),
  ]);

  return {
    unread: unread + dueCount,
    notifications: [...dueActivities.map((activity): UserNotificationDTO => ({
      id:`activity:${activity.id}`,kind:"ACTIVIDAD_PROGRAMADA",kindLabel:"Recordatorio de actividad",
      title: `${activity.scheduledAt && activity.scheduledAt < new Date() ? "Actividad vencida" : "Actividad próxima"} · ${activity.customer?.name ?? activity.lead?.name ?? "Seguimiento"}`,
      body:activity.description ?? "Revisa tu actividad programada.",href:"/panel/actividades",readAt:null,createdAt:activity.scheduledAt!.toISOString(),
    })), ...rows.map((row) => {
      const kind = row.kind as UserNotificationKindValue;
      return {
        id: row.id,
        kind,
        kindLabel: userNotificationKindLabels[kind] ?? row.kind,
        title: row.title,
        body: row.body,
        href: hrefForNotification({
          kind,
          customerId: row.customerId,
          leadTrackingCode: row.lead?.trackingCode ?? null,
        }),
        readAt: row.readAt ? row.readAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
      };
    })],
  };
}

/**
 * Marca uno o todos como leídos.
 *
 * `updateMany` con `userId` en el `where` es lo que hace imposible marcar el
 * aviso de otro: un identificador ajeno simplemente no encuentra fila. No hace
 * falta comprobar antes y actuar después — la comprobación ES la escritura.
 */
export async function markNotificationsReadAction(input: {
  notificationId?: string | null;
}): Promise<{ ok: boolean }> {
  if (!isDatabaseConfigured()) return { ok: false };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false };

  await getPrisma().userNotification.updateMany({
    where: {
      userId: session.uid,
      readAt: null,
      ...(input.notificationId ? { id: input.notificationId } : {}),
    },
    data: { readAt: new Date() },
  });
  return { ok: true };
}
