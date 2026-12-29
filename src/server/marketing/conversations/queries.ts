import { Prisma, type WhatsAppMessageDirection, type WhatsAppMessageStatus } from "@prisma/client";

import { requireAuth } from "@/server/auth/context";
import { getPrisma } from "@/server/db/prisma";
import { resolveGrantCoverage } from "@/server/permissions/service";

const conversationPageSize = 24;
const messagePageSize = 60;

export const whatsappSupervisionAuditAction = "MARKETING_WHATSAPP_CONVERSATION_VIEWED";

type Filters = {
  branch: string;
  search: string;
  thread: string;
  page: number;
  messagePage: number;
};

type Conversation = {
  kind: "Customer" | "Lead";
  recordId: string;
  lineId: string;
  branchId: string;
  anchorId: string;
  contact: string;
  advisor: string;
  branch: string;
  line: string;
  lastAt: Date;
};

type Message = {
  id: string;
  direction: WhatsAppMessageDirection;
  status: WhatsAppMessageStatus;
  body: string | null;
  template: string | null;
  mediaType: string | null;
  origin: string | null;
  sender: string | null;
  sentAt: Date;
};

const recordId = Prisma.sql`COALESCE(c.id, l.id)`;
const kind = Prisma.sql`CASE WHEN c.id IS NOT NULL THEN 'Customer' ELSE 'Lead' END`;
const contact = Prisma.sql`COALESCE(c.name, l.name)`;
const conversationFields = Prisma.sql`
  ${kind} AS kind,
  ${recordId} AS "recordId",
  w."businessNumberId" AS "lineId",
  b.id AS "branchId",
  w.id AS "anchorId",
  ${contact} AS contact,
  advisor.name AS advisor,
  b.name AS branch,
  COALESCE(ml.label, 'WhatsApp Business') AS line,
  w.created_at AS "lastAt"
`;

function scopedMessages(branchIds: string[]) {
  const legacyLine = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null;
  return Prisma.sql`
    FROM whatsapp_messages w
    LEFT JOIN customers c ON c.id = w.customer_id
    LEFT JOIN leads l ON l.id = w.lead_id
    JOIN branches b ON b.id = COALESCE(c.branch_id, l.branch_id)
    LEFT JOIN "MessagingLine" ml ON ml.id = w."businessNumberId"
    JOIN users advisor ON advisor.id = COALESCE(c."deskOwnerId", c.assigned_seller_id, l.assigned_seller_id)
    LEFT JOIN users sender ON sender.id = w."senderId"
    WHERE b.id IN (${Prisma.join(branchIds)})
      AND (ml.id IS NOT NULL OR w."businessNumberId" = ${legacyLine})
      AND (ml."branchId" IS NULL OR ml."branchId" = b.id)
      AND (
        (c.id IS NOT NULL AND c.archived_at IS NULL AND (
          l.id IS NULL OR (l.branch_id = b.id AND l.customer_id = c.id)
        ))
        OR (c.id IS NULL AND l.id IS NOT NULL AND l.customer_id IS NULL
            AND l.archived_at IS NULL AND l.status <> 'DESCARTADO')
      )
  `;
}

export async function getWhatsAppSupervision(filters: Filters) {
  const session = await requireAuth();
  if (session.roleEnum !== "ADMIN" && session.roleEnum !== "MARKETING") return null;

  return getPrisma().$transaction(async (tx) => {
    const coverage = await resolveGrantCoverage(
      tx,
      { id: session.uid, role: session.roleEnum },
      "MARKETING_SUPERVISAR_CONVERSACIONES",
    );
    if (!coverage) return null;

    const branches = await tx.branch.findMany({
      where: {
        isActive: true,
        ...(coverage.global ? {} : { id: { in: [...coverage.branchIds] } }),
      },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    });
    const branchIds = branches
      .filter((branch) => !filters.branch || branch.code === filters.branch)
      .map((branch) => branch.id);
    if (!branchIds.length) {
      return { branches, conversations: [], hasNextPage: false, thread: null };
    }

    const scope = scopedMessages(branchIds);
    const search = filters.search
      ? Prisma.sql`AND (strpos(lower(${contact}), lower(${filters.search})) > 0
                        OR strpos(lower(advisor.name), lower(${filters.search})) > 0)`
      : Prisma.empty;
    const list = await tx.$queryRaw<Conversation[]>(Prisma.sql`
      SELECT recent.*
      FROM (
        SELECT DISTINCT ON (${kind}, ${recordId}, w."businessNumberId")
          ${conversationFields}
        ${scope}
        ${search}
        ORDER BY ${kind}, ${recordId}, w."businessNumberId", w.created_at DESC, w.id DESC
      ) AS recent
      ORDER BY recent."lastAt" DESC, recent."anchorId" DESC
      LIMIT ${conversationPageSize + 1}
      OFFSET ${(filters.page - 1) * conversationPageSize}
    `);
    const result = {
      branches,
      conversations: list.slice(0, conversationPageSize),
      hasNextPage: list.length > conversationPageSize,
    };
    if (!filters.thread) return { ...result, thread: null };

    const [selection] = await tx.$queryRaw<Conversation[]>(Prisma.sql`
      SELECT ${conversationFields}
      ${scope}
      AND w.id = ${filters.thread}
    `);
    if (!selection) return { ...result, thread: null };

    const messages = await tx.$queryRaw<Message[]>(Prisma.sql`
      SELECT w.id, w.direction, w.status, w.body, w.template_name AS template,
             w."mediaType", w.origin, sender.name AS sender, w.created_at AS "sentAt"
      ${scope}
      AND ${kind} = ${selection.kind}
      AND ${recordId} = ${selection.recordId}
      AND w."businessNumberId" = ${selection.lineId}
      ORDER BY w.created_at DESC, w.id DESC
      LIMIT ${messagePageSize + 1}
      OFFSET ${(filters.messagePage - 1) * messagePageSize}
    `);
    await tx.userAuditLog.create({
      data: {
        actorUserId: session.uid,
        action: whatsappSupervisionAuditAction,
        targetType: selection.kind,
        targetId: selection.recordId,
        description: JSON.stringify({ branchId: selection.branchId, lineId: selection.lineId }),
      },
    });

    return {
      ...result,
      thread: {
        ...selection,
        messages: messages.slice(0, messagePageSize).reverse(),
        hasOlder: messages.length > messagePageSize,
      },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
