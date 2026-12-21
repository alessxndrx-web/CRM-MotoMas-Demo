import { TransfersDbPanel } from "@/features/operations/modules/transfers-db/transfers-db-panel";
import { listActiveBranches } from "@/server/branches/queries";
import {
  canManageTransfers,
  canApproveTransfers,
  getOperationsScopeForUser,
} from "@/server/auth/access";
import { requireAuth } from "@/server/auth/context";
import { isDatabaseConfigured } from "@/server/db/prisma";
import { listTransfers } from "@/server/operations/queries";
import { TransfersPanel } from "@/features/operations/modules/transfers/transfers-panel";

export const dynamic = "force-dynamic";
export default async function TransfersPage() {
  const s = await requireAuth();
  if (!canManageTransfers(s.roleEnum))
    return <p>Tu rol no tiene acceso a traslados.</p>;
  if (!isDatabaseConfigured()) return <TransfersPanel />;
  const branches = await listActiveBranches();
  const home = s.roleEnum === "ADMIN" ? null : s.branchId;
  if (home !== null && !branches.some((b) => b.code === home))
    return <p>Necesitás una sucursal activa para operar traslados.</p>;
  const transfers = await listTransfers(
    getOperationsScopeForUser(s.roleEnum, s.branchId, s.uid),
  );
  return (
    <TransfersDbPanel
      branches={branches}
      home={home}
      canApprove={canApproveTransfers(s.roleEnum)}
      transfers={transfers}
    />
  );
}
