"use client";

import { useRouter } from "next/navigation";
import { ArrowDownToLine, ArrowUpFromLine, PackagePlus } from "lucide-react";
import { useMemo, useState, useTransition, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  registerEgress,
  registerIngress,
  moveMotorcycleInventory,
} from "@/server/inventory/actions";
import {
  egressReasons,
  companyLabel,
  motorcycleCompanies,
  motorcycleCompanyLabels,
  unitStatusLabels,
  type InventoryMovementDTO,
  type InventoryUnitDTO,
  type MotorcycleUnitStatusValue,
} from "@/server/inventory/shared";
import { SHOW_TECHNICAL_LABELS } from "@/shared/feature-flags";

type BranchOption = { code: string; name: string };
type Banner = { tone: "ok" | "error"; message: string } | null;

const today = () => new Date().toISOString().slice(0, 10);
const selectStyle = "mt-1 block h-11 w-full rounded-xl border border-sb-field bg-sb-surface px-3 text-sm text-sb-text";

function CompanyField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="text-sm font-medium">
      {label}
      <select className={selectStyle} required value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Selecciona una empresa</option>
        {motorcycleCompanies.map((company) => <option value={company} key={company}>{motorcycleCompanyLabels[company]}</option>)}
      </select>
    </label>
  );
}

export function InventoryMovementsClient({
  branchOptions,
  catalogModels,
  dbConfigured,
  isBranchLocked,
  canTransferBranches,
  movements,
  units,
}: {
  branchOptions: BranchOption[];
  /** Patch CRM-INT1 — el catálogo general; la unidad se enlaza a su modelo. */
  catalogModels: Array<{ id: string; label: string; brand: string | null; model: string }>;
  dbConfigured: boolean;
  isBranchLocked: boolean;
  canTransferBranches: boolean;
  movements: InventoryMovementDTO[];
  units: InventoryUnitDTO[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [ingressBanner, setIngressBanner] = useState<Banner>(null);
  const [ingress, setIngress] = useState({
    catalogModelId: "",
    name: "",
    brand: "",
    model: "",
    year: "2026",
    chassisNumber: "",
    engineNumber: "",
    color: "",
    branchCode: branchOptions[0]?.code ?? "",
    entryDate: today(),
    notes: "",
    company: "",
  });

  const egressableUnits = useMemo(
    () =>
      units.filter(
        (unit) => !unit.exitDate && !["IN_TRANSFER", "EXITED", "SOLD", "DELIVERED", "CANCELLED"].includes(unit.status),
      ),
    [units],
  );
  const [egressBanner, setEgressBanner] = useState<Banner>(null);
  const [egress, setEgress] = useState({
    unitId: "",
    reason: egressReasons[0].value as string,
    exitDate: today(),
    notes: "",
  });

  function submitIngress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIngressBanner(null);
    startTransition(async () => {
      const result = await registerIngress(ingress);
      if (!result.ok) {
        setIngressBanner({ tone: "error", message: result.error });
        return;
      }
      setIngressBanner({ tone: "ok", message: "Ingreso registrado correctamente." });
      setIngress((current) => ({
        ...current,
        catalogModelId: "",
        name: "",
        brand: "",
        model: "",
        chassisNumber: "",
        engineNumber: "",
        color: "",
        notes: "",
        company: "",
      }));
      router.refresh();
    });
  }

  function submitEgress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEgressBanner(null);
    if (!egress.unitId) {
      setEgressBanner({ tone: "error", message: "Selecciona una unidad." });
      return;
    }
    startTransition(async () => {
      const result = await registerEgress({ ...egress, company: egressUnit?.company ?? egressOrigin });
      if (!result.ok) {
        setEgressBanner({ tone: "error", message: result.error });
        return;
      }
      setEgressBanner({ tone: "ok", message: "Egreso registrado correctamente." });
      setEgress((current) => ({ ...current, unitId: "", notes: "" }));
      router.refresh();
    });
  }
  const egressUnit = egressableUnits.find((unit) => unit.id === egress.unitId);
  const [egressOrigin, setEgressOrigin] = useState("");
  const [pool, setPool] = useState({ unitId: "", origin: "", destination: "", reason: "" });
  const [poolBanner, setPoolBanner] = useState<Banner>(null);
  const poolUnits = units.filter((unit) => unit.status === "AVAILABLE" && !unit.exitDate);
  const poolUnit = poolUnits.find((unit) => unit.id === pool.unitId);

  function submitPool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!poolUnit) return;
    setPoolBanner(null);
    startTransition(async () => {
      const result = await moveMotorcycleInventory({
        ...pool,
        origin: poolUnit.company ?? pool.origin,
        expectedInventory: poolUnit.inventoryCompany,
      });
      if (result.ok) {
        setPool({ unitId: "", origin: "", destination: "", reason: "" });
        setPoolBanner({ tone: "ok", message: "Inventario actualizado. La empresa de origen y el VIN se conservan." });
        router.refresh();
      } else setPoolBanner({ tone: "error", message: result.error });
    });
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-6 xl:grid-cols-2">
        {/* Ingress */}
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <ArrowDownToLine className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-slate-900">Registrar ingreso</h3>
              <p className="text-xs text-slate-500">Alta de una unidad al inventario.</p>
            </div>
          </div>

          <form className="mt-5 grid gap-4" onSubmit={submitIngress}>
            <CompanyField label="Empresa de origen e inventario inicial" value={ingress.company} onChange={(company) => setIngress({ ...ingress, company })} />
            <label className="block">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">Modelo del catálogo</span>
              <select
                className="h-11 w-full rounded-xl border border-slate-200 bg-sb-surface px-4 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500"
                onChange={(event) => {
                  const selected = catalogModels.find((item) => item.id === event.target.value);
                  setIngress({
                    ...ingress,
                    catalogModelId: event.target.value,
                    brand: selected?.brand ?? ingress.brand,
                    model: selected?.model ?? ingress.model,
                    name: selected?.label ?? ingress.name,
                  });
                }}
                required
                value={ingress.catalogModelId}
              >
                <option value="">Elige el modelo</option>
                {catalogModels.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-slate-500">
                Obligatorio: es lo que permite contar existencias por modelo en leads y campañas. Si el modelo no
                aparece, pide al Administrador que lo dé de alta en Catálogo de motos.
              </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Nombre" onChange={(v) => setIngress({ ...ingress, name: v })} required value={ingress.name} />
              <TextField label="Marca" onChange={(v) => setIngress({ ...ingress, brand: v })} required value={ingress.brand} />
              <TextField label="Modelo" onChange={(v) => setIngress({ ...ingress, model: v })} required value={ingress.model} />
              <TextField label="Año" onChange={(v) => setIngress({ ...ingress, year: v })} required type="number" value={ingress.year} />
              <TextField label="Número de chasis" onChange={(v) => setIngress({ ...ingress, chassisNumber: v })} required value={ingress.chassisNumber} />
              <TextField label="Número de motor" onChange={(v) => setIngress({ ...ingress, engineNumber: v })} value={ingress.engineNumber} />
              <TextField label="Color" onChange={(v) => setIngress({ ...ingress, color: v })} value={ingress.color} />
              <TextField label="Fecha de ingreso" onChange={(v) => setIngress({ ...ingress, entryDate: v })} type="date" value={ingress.entryDate} />
            </div>

            <label className="block">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">Sucursal</span>
              {isBranchLocked ? (
                <div className="flex h-11 items-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-600">
                  {branchOptions[0]?.name ?? "Sucursal"}
                  <span className="ml-2 text-xs text-slate-400">(fija por tu rol)</span>
                </div>
              ) : (
                <select
                  className="h-11 w-full rounded-xl border border-slate-200 bg-sb-surface px-4 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500"
                  onChange={(event) => setIngress({ ...ingress, branchCode: event.target.value })}
                  value={ingress.branchCode}
                >
                  {branchOptions.map((branch) => (
                    <option key={branch.code} value={branch.code}>{branch.name}</option>
                  ))}
                </select>
              )}
            </label>

            <TextField label="Observaciones" onChange={(v) => setIngress({ ...ingress, notes: v })} value={ingress.notes} />

            <BannerView banner={ingressBanner} />

            <Button disabled={pending || !dbConfigured} type="submit">
              <PackagePlus className="h-4 w-4" />
              Registrar ingreso
            </Button>
          </form>
        </Card>

        {/* Egress */}
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-red-700">
              <ArrowUpFromLine className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-slate-900">Registrar egreso</h3>
              <p className="text-xs text-slate-500">Baja o salida de una unidad. {canTransferBranches && <a className="underline" href="/panel/traslados">Trasladar entre sucursales</a>}</p>
            </div>
          </div>

          <form className="mt-5 grid gap-4" onSubmit={submitEgress}>
            <label className="block">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">Unidad</span>
              <select
                className="h-11 w-full rounded-xl border border-slate-200 bg-sb-surface px-4 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500"
                onChange={(event) => {
                  setEgress({ ...egress, unitId: event.target.value });
                  setEgressOrigin("");
                }}
                required
                value={egress.unitId}
              >
                <option value="">Selecciona una unidad disponible</option>
                {egressableUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.chassisNumber} · {unit.name} · {unit.branchName} · {companyLabel(unit.company)}
                  </option>
                ))}
              </select>
            </label>
            {egressUnit && (egressUnit.company ? (
              <p className="text-sm text-sb-text-secondary">Origen {companyLabel(egressUnit.company)} · Inventario {companyLabel(egressUnit.inventoryCompany)}</p>
            ) : <CompanyField label="Empresa de origen de la moto" value={egressOrigin} onChange={setEgressOrigin} />)}

            <label className="block">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">Motivo</span>
              <select
                className="h-11 w-full rounded-xl border border-slate-200 bg-sb-surface px-4 text-sm font-semibold text-slate-900 outline-none transition focus:border-blue-500"
                onChange={(event) => setEgress({ ...egress, reason: event.target.value })}
                value={egress.reason}
              >
                {egressReasons.map((reason) => (
                  <option key={reason.value} value={reason.value}>{reason.label}</option>
                ))}
              </select>
            </label>

            <TextField label="Fecha de egreso" onChange={(v) => setEgress({ ...egress, exitDate: v })} type="date" value={egress.exitDate} />
            <TextField label="Observaciones" onChange={(v) => setEgress({ ...egress, notes: v })} value={egress.notes} />

            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700">
              El egreso registra la salida de la unidad y no puede deshacerse. La
              unidad dejará de estar disponible.
            </div>

            <BannerView banner={egressBanner} />

            <Button disabled={pending || !dbConfigured || !egressableUnits.length} type="submit" variant="danger">
              <ArrowUpFromLine className="h-4 w-4" />
              Registrar egreso
            </Button>
          </form>
        </Card>
      </div>

      <Card className="space-y-4 p-6">
        <div>
          <h3 className="text-base font-semibold">Mover entre inventarios</h3>
          <p className="text-sm text-sb-text-muted">Conserva el VIN y la sucursal. El historial registra el inventario anterior y el nuevo.</p>
        </div>
        <form className="grid items-end gap-3 sm:grid-cols-2" onSubmit={submitPool}>
          <label className="text-sm font-medium">
            Unidad disponible
            <select className={selectStyle} required value={pool.unitId} onChange={(event) => setPool({ unitId: event.target.value, origin: "", destination: "", reason: "" })}>
              <option value="">Selecciona una unidad</option>
              {poolUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.chassisNumber} · {unit.name} · {companyLabel(unit.inventoryCompany)}</option>)}
            </select>
          </label>
          {poolUnit && !poolUnit.company && <CompanyField label="Empresa de origen" value={pool.origin} onChange={(origin) => setPool({ ...pool, origin })} />}
          <CompanyField label="Inventario de destino" value={pool.destination} onChange={(destination) => setPool({ ...pool, destination })} />
          <TextField label="Motivo del cambio" value={pool.reason} onChange={(reason) => setPool({ ...pool, reason })} required />
          <Button disabled={pending || !dbConfigured || !poolUnit} type="submit">Guardar cambio de inventario</Button>
        </form>
        <BannerView banner={poolBanner} />
      </Card>

      {/* Units */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-5">
          <h3 className="text-base font-semibold text-slate-900">Unidades registradas</h3>
          <p className="text-xs text-slate-500">{units.length} unidad(es) en el alcance actual.</p>
        </div>
        {units.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Chasis</th>
                  <th className="px-5 py-3">Unidad</th>
                  <th className="px-5 py-3">Año</th>
                  <th className="px-5 py-3">Color</th>
                  <th className="px-5 py-3">Sucursal</th>
                  <th className="px-5 py-3">Empresa de origen</th>
                  <th className="px-5 py-3">Inventario actual</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3">Ingreso</th>
                  <th className="px-5 py-3">Egreso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {units.map((unit) => (
                  <tr className="hover:bg-slate-100" key={unit.id}>
                    <td className="px-5 py-4 font-mono font-bold text-slate-900">{unit.chassisNumber}</td>
                    <td className="px-5 py-4 text-slate-600">{unit.name}</td>
                    <td className="px-5 py-4 text-slate-500">{unit.year}</td>
                    <td className="px-5 py-4 text-slate-500">{unit.color ?? "—"}</td>
                    <td className="px-5 py-4 text-slate-500">{unit.branchName}</td>
                    <td className="px-5 py-4 text-slate-500">{companyLabel(unit.company)}</td>
                    <td className="px-5 py-4 text-slate-500">{companyLabel(unit.inventoryCompany)}</td>
                    <td className="px-5 py-4"><StatusBadge status={unit.status} /></td>
                    <td className="px-5 py-4 text-slate-500">{formatDate(unit.entryDate)}</td>
                    <td className="px-5 py-4 text-slate-500">{unit.exitDate ? formatDate(unit.exitDate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-sm leading-6 text-slate-500">
            {dbConfigured
              ? "Aún no hay unidades registradas en este alcance. Registra un ingreso para comenzar."
              : SHOW_TECHNICAL_LABELS
                ? "Configura la base de datos para ver y registrar unidades reales."
                : "Esta sección aún no está disponible."}
          </div>
        )}
      </Card>

      {/* Movements */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-5">
          <h3 className="text-base font-semibold text-slate-900">Historial de movimientos</h3>
          <p className="text-xs text-slate-500">Últimos ingresos y egresos del alcance actual.</p>
        </div>
        {movements.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-5 py-3">Tipo</th>
                  <th className="px-5 py-3">Unidad</th>
                  <th className="px-5 py-3">Sucursal</th>
                  <th className="px-5 py-3">Motivo</th>
                  <th className="px-5 py-3">Inventario</th>
                  <th className="px-5 py-3">Registrado por</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {movements.map((movement) => (
                  <tr className="hover:bg-slate-100" key={movement.id}>
                    <td className="px-5 py-4 text-slate-500">{formatDate(movement.date)}</td>
                    <td className="px-5 py-4"><Badge tone={movementTone(movement.type)}>{movement.typeLabel}</Badge></td>
                    <td className="px-5 py-4 text-slate-600">
                      <span className="font-mono text-xs text-slate-500">{movement.unitChassis}</span>
                      <div className="text-xs text-slate-500">{movement.unitName}</div>
                    </td>
                    <td className="px-5 py-4 text-slate-500">{movement.branchName}</td>
                    <td className="px-5 py-4 text-slate-500">
                      {movement.reason}
                      {movement.notes && <p className="mt-1 max-w-sm break-words text-xs">{movement.notes}</p>}
                    </td>
                    <td className="px-5 py-4 text-slate-500">
                      {movement.previousInventoryCompany && `${companyLabel(movement.previousInventoryCompany)} → `}
                      {companyLabel(movement.inventoryCompany)}
                    </td>
                    <td className="px-5 py-4 text-slate-500">{movement.createdByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-8 text-sm leading-6 text-slate-500">Sin movimientos registrados todavía.</div>
        )}
      </Card>
    </div>
  );
}

function TextField({
  label,
  onChange,
  required,
  type = "text",
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  value: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      <input
        className="h-11 w-full rounded-xl border border-slate-200 bg-sb-surface px-4 text-sm text-slate-900 outline-none transition focus:border-blue-500"
        onChange={(event) => onChange(event.target.value)}
        required={required}
        type={type}
        value={value}
      />
    </label>
  );
}

function BannerView({ banner }: { banner: Banner }) {
  if (!banner) return null;
  return (
    <div
      role={banner.tone === "ok" ? "status" : "alert"}
      className={
        banner.tone === "ok"
          ? "rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700"
          : "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
      }
    >
      {banner.message}
    </div>
  );
}

function StatusBadge({ status }: { status: MotorcycleUnitStatusValue }) {
  const tone =
    status === "AVAILABLE"
      ? "green"
      : status === "RESERVED" || status === "IN_TRANSFER"
        ? "yellow"
        : status === "SOLD" || status === "DELIVERED"
          ? "blue"
          : "red";
  return <Badge tone={tone}>{unitStatusLabels[status]}</Badge>;
}

function movementTone(type: string): "green" | "red" | "blue" | "yellow" | "gray" {
  if (type === "INGRESO" || type === "TRASLADO_ENTRADA") return "green";
  if (type === "EGRESO" || type === "TRASLADO_SALIDA") return "red";
  if (type === "VENTA" || type === "ENTREGA") return "blue";
  if (type === "RESERVA") return "yellow";
  return "gray";
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("es-NI", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}
