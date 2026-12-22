import Link from "next/link";
import { ArrowLeft, History, UsersRound } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/server/auth/context";
import { getPrisma } from "@/server/db/prisma";
import { Lines } from "./lines";
import { Team } from "./team";

function changeReason(description: string | null) {
  try {
    const reason: unknown = JSON.parse(description ?? "{}")?.change?.reason;
    return typeof reason === "string" ? reason : "Motivo sin registrar";
  } catch {
    return "Motivo sin registrar";
  }
}

export default async function TeamSettingsPage() {
  const session = await requireRole(["ADMIN"]);
  const db = getPrisma();
  const [users, branches, logs, lines] = await Promise.all([
    db.user.findMany({
      where: { id: { not: session.uid } },
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, department: true, branchId: true, role: true,
        isActive: true, commercialBranches: { select: { id: true } },
      },
    }),
    db.branch.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.userAuditLog.findMany({
      where: { action: "TEAM_CHANGED" }, take: 30, orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, description: true, targetId: true, actor: { select: { name: true } } },
    }),
    db.messagingLine.findMany({ orderBy: { label: "asc" } }),
  ]);
  const names = new Map(users.map(({ id, name }) => [id, name]));
  const date = new Intl.DateTimeFormat("es-NI", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Managua" });

  return (
    <section className="space-y-6">
      <Link href="/panel/configuracion" className="inline-flex items-center gap-2 text-sm font-semibold text-sb-accent">
        <ArrowLeft aria-hidden className="size-4" /> Usuarios y configuración
      </Link>
      <PageHeader title="Equipo y traslados" description="Administra cuentas y revisa qué cartera se trasladará antes de confirmar un cambio de sede." />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><UsersRound aria-hidden className="size-5 text-sb-accent" /> Cuenta y sucursales</h2>
          <Team users={users} branches={branches} />
        </Card>
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><History aria-hidden className="size-5 text-sb-accent" /> Últimos cambios</h2>
          {logs.length ? (
            <ul className="divide-y divide-sb-border">
              {logs.map((log) => (
                <li key={log.id} className="space-y-1 py-3 text-sm">
                  <p className="font-medium text-sb-text">{names.get(log.targetId ?? "") ?? "Usuario"}</p>
                  <p className="break-words text-sb-text-secondary">{changeReason(log.description)}</p>
                  <p className="text-xs text-sb-text-muted">{date.format(log.createdAt)} · {log.actor?.name ?? "Sistema"}</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-sb-text-muted">Todavía no hay cambios registrados.</p>}
        </Card>
      </div>
      <Lines branches={branches} lines={lines} sellers={users.filter((user) => user.isActive && (user.role === "VENDEDOR" || user.role === "LIDER_VENTAS"))} />
    </section>
  );
}
