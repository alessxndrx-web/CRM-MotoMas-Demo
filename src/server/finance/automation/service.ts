import { Prisma } from "@prisma/client";

import type { AutoPostingMode } from "@/server/finance/automation/mode";
import { FinancialRuleError } from "@/server/finance/errors";
import { previewPosting, runPostingPipeline, type PostingPipelineOptions } from "@/server/finance/posting/pipeline";
import type { PostingComponentValue, PostingEventValue, PostingSourceType } from "@/server/finance/posting/shared";
import type { FinancialTransactionContext } from "@/server/finance/transaction";

export type OperationalFact = {
  event: PostingEventValue;
  sourceType: PostingSourceType;
  sourceId: string;
  branchId: string;
  documentDate: Date;
  stage: "CAPTURE" | "RECOGNITION";
  currency?: string | null;
  functionalCurrency?: string | null;
  exchangeRate?: Prisma.Decimal | null;
  functionalTotal?: Prisma.Decimal | null;
  description: string;
  amounts?: Partial<Record<PostingComponentValue, string>>;
  blockedReason?: string;
  warning?: string;
  sourceDetails?: Prisma.InputJsonValue;
};

export async function recordOperationalPosting(
  ctx: FinancialTransactionContext,
  mode: Exclude<AutoPostingMode, "off"> | "deferred",
  fact: OperationalFact,
  options: PostingPipelineOptions & {
    prepareDocument?: () => Promise<string | null>;
    existingPostingRecordId?: string;
    validateDraft?: (draft: Awaited<ReturnType<typeof previewPosting>>) => Promise<void>;
  } = {},
) {
  const key = `${fact.sourceType}:${fact.sourceId}`;
  const existing = await ctx.tx.operationalPosting.findUnique({ where: { key } });
  if (existing?.postingRecordId && existing.status !== "REVERSED") return existing;
  const { prepareDocument, existingPostingRecordId, validateDraft, ...pipelineOptions } = options;

  const save = (status: string, message?: string, draft?: Prisma.InputJsonValue, postingRecordId?: string) => {
    const data = {
      stage: fact.stage,
      documentDate: fact.documentDate,
      status,
      currency: fact.currency ?? null,
      functionalCurrency: fact.functionalCurrency ?? null,
      sourceDetails: fact.sourceDetails ?? Prisma.DbNull,
      exchangeRate: fact.exchangeRate ?? null,
      functionalTotal: fact.functionalTotal ?? null,
      message: message ?? null,
      draft: draft ?? Prisma.DbNull,
      postingRecordId: postingRecordId ?? null,
    };
    return ctx.tx.operationalPosting.upsert({
      where: { key },
      create: { ...data, key, sourceType: fact.sourceType, sourceId: fact.sourceId, branchId: fact.branchId },
      update: data,
    });
  };

  if (existingPostingRecordId) return save("LINKED_POSTING", fact.warning, undefined, existingPostingRecordId);

  const active = await ctx.tx.postingRecord.findUnique({ where: { activeIdempotencyKey: key } });
  if (active) {
    ctx.ensure(active.status === "CONTABILIZADO" && active.event === fact.event &&
      active.sourceType === fact.sourceType && active.sourceId === fact.sourceId && active.branchId === fact.branchId,
    "La clave de contabilización ya pertenece a otra operación.");
    return save("LINKED_POSTING", fact.warning, undefined, active.id);
  }

  if (mode === "deferred") {
    return save("PENDING_POSTING", fact.blockedReason ?? "Movimiento pendiente de revisión contable.");
  }

  if (fact.blockedReason) {
    if (mode === "strict" && fact.stage === "RECOGNITION") return ctx.fail(fact.blockedReason);
    return save("PENDING_POSTING", fact.blockedReason);
  }
  if (!fact.amounts || Object.values(fact.amounts).every((amount) => amount === "0.00")) {
    return save("NO_MOVEMENT", fact.warning);
  }

  const request = {
    event: fact.event,
    source: { type: fact.sourceType, id: fact.sourceId },
    branchId: fact.branchId,
    accountingDate: fact.documentDate,
    currency: fact.functionalCurrency ?? null,
    description: fact.description,
    idempotencyKey: key,
    payload: fact.amounts,
  };
  let preview;
  try {
    preview = await previewPosting(ctx, request, pipelineOptions);
    await validateDraft?.(preview);
  } catch (error) {
    if (!(error instanceof FinancialRuleError) || (mode === "strict" && fact.stage === "RECOGNITION")) throw error;
    return save("PENDING_POSTING", error.message);
  }

  if (mode === "preview" || fact.stage === "CAPTURE") {
    return save("PREVIEW", fact.warning, preview.draft);
  }

  const accountingDocumentId = await prepareDocument?.();
  const posting = await runPostingPipeline(ctx, request, { ...pipelineOptions, accountingDocumentId });
  return save("POSTED", fact.warning, preview.draft, posting.postingRecordId);
}
