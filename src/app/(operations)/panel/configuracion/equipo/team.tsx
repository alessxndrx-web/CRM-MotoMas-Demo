"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { roleEnumToSpanish, userRoleEnums, type UserRoleEnum } from "@/server/auth/roles";
import { planTeam, type TeamResult } from "@/server/crm/team";

type Branch = { id: string; name: string };
type Member = Branch & {
  role: UserRoleEnum;
  branchId: string | null;
  department: string | null;
  isActive: boolean;
  commercialBranches: { id: string }[];
};

const field = "mt-1 block min-h-10 w-full rounded-lg border border-sb-field bg-sb-surface px-3 py-2 text-sm text-sb-text";

export function Team({ users, branches }: { users: Member[]; branches: Branch[] }) {
  const router = useRouter();
  const [id, select] = useState("");
  const [result, setResult] = useState<TeamResult>();
  const [busy, startTransition] = useTransition();
  const [excluded, setExcluded] = useState<string[]>([]);
  const user = users.find((row) => row.id === id);

  function clearPreview() {
    setResult(undefined);
    setExcluded([]);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    for (const item of excluded) form.append("exclude", item);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const confirm = submitter?.getAttribute("value") === "confirm" ? result?.token : undefined;
    startTransition(async () => {
      const next = await planTeam(form, confirm);
      setResult(next);
      if (next.done) {
        setExcluded([]);
        router.refresh();
      }
    });
  }

  return (
    <>
      <label className="block text-sm font-medium text-sb-text">
        Persona
        <select className={field} value={id} disabled={busy} onChange={(event) => { select(event.target.value); clearPreview(); }}>
          <option value="">Selecciona una cuenta</option>
          {users.map((row) => <option key={row.id} value={row.id}>{row.name} · {roleEnumToSpanish[row.role]}</option>)}
        </select>
      </label>
      {user && (
        <form key={id} className="space-y-4" onSubmit={handleSubmit}>
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2" onChange={clearPreview}>
              <input type="hidden" name="id" value={id} />
              <label className="text-sm font-medium">Nombre<input className={field} required name="name" maxLength={120} defaultValue={user.name} /></label>
              <label className="text-sm font-medium">Departamento<input className={field} name="department" maxLength={100} defaultValue={user.department ?? ""} /></label>
              <label className="text-sm font-medium">
                Rol
                <select className={field} name="role" defaultValue={user.role}>
                  {userRoleEnums.map((role) => <option key={role} value={role}>{roleEnumToSpanish[role]}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">
                Sucursal de destino
                <select className={field} name="branch" defaultValue={user.branchId ?? ""}>
                  <option value="">Sin sede</option>
                  {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                </select>
              </label>
              <div className="rounded-lg bg-sb-surface-muted p-3 text-sm">
                <p className="text-xs text-sb-text-muted">Sucursal actual</p>
                <p className="font-semibold">{branches.find((branch) => branch.id === user.branchId)?.name ?? "Sin sede activa"}</p>
              </div>
              <div className="space-y-2 self-center">
                <label className="flex items-center gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={user.isActive} /> Cuenta activa</label>
                <label className="flex items-center gap-2 text-sm"><input name="move" type="checkbox" defaultChecked /> Llevar cartera activa al cambiar de sede</label>
              </div>
              <details className="rounded-lg border border-sb-border p-3 sm:col-span-2">
                <summary className="cursor-pointer text-sm font-semibold">Sucursales habilitadas para Call Center</summary>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {branches.map((branch) => (
                    <label className="flex items-center gap-2 text-sm" key={branch.id}>
                      <input type="checkbox" name="grants" value={branch.id} defaultChecked={user.commercialBranches.some(({ id }) => id === branch.id)} />
                      {branch.name}
                    </label>
                  ))}
                </div>
              </details>
              <label className="text-sm font-medium sm:col-span-2">Motivo del cambio<input className={field} name="reason" required minLength={5} maxLength={300} /></label>
            </div>
            <Button type="submit" variant="secondary" disabled={busy}>Calcular vista previa</Button>
            {(busy || result?.error || result?.done) && <p role="status" className="text-sm">{busy ? "Verificando…" : result?.error ?? result?.done}</p>}
            {result?.rows && (
              <section className="space-y-3 rounded-xl border border-sb-border bg-sb-surface-muted p-4">
                <h3 className="font-semibold">Vista previa de la cartera</h3>
                <p className="text-sm text-sb-text-muted">{result.rows.length} clientes · {result.conversations} atenciones · {result.unlinked} contactos sin vincular excluidos</p>
                {result.rows.map((row) => (
                  <label key={row.id} className="flex flex-wrap items-center gap-2 border-t border-sb-border py-2 text-sm">
                    <input type="checkbox" checked={excluded.includes(row.id)} onChange={(event) => {
                      const checked = event.target.checked;
                      setExcluded((current) => checked ? [...current, row.id] : current.filter((key) => key !== row.id));
                      setResult((current) => current && { ...current, token: undefined });
                    }} />
                    Excluir a {row.name}
                    <Badge tone={row.status === "Conflicto" ? "yellow" : "gray"}>{row.status}</Badge>
                    <span className="text-sb-text-muted">{row.files} expedientes · {row.tasks} tareas · {row.leads} oportunidades</span>
                  </label>
                ))}
                <p className="text-xs text-sb-text-muted">Los clientes excluidos conservan su asignación y sede. Recalcula la vista previa si cambias la selección.</p>
                <Button type="submit" value="confirm" disabled={!result.token}>Confirmar cambios</Button>
              </section>
            )}
          </fieldset>
        </form>
      )}
    </>
  );
}
