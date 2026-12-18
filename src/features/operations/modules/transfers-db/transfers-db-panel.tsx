"use client";
import { useState, useTransition, useEffect, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, RefreshCw } from "lucide-react";
import {
  approveTransfer,
  cancelTransfer,
  createTransfer,
  dispatchTransfer,
  findTransferUnits,
  receiveTransfer,
} from "@/server/operations/actions";
import type { TransferDTO } from "@/server/operations/shared";

type Branch = { code: string; name: string };
type Props = {
  home: string | null;
  branches: Branch[];
  canApprove: boolean;
  transfers: TransferDTO[];
};
const field =
  "block mt-1 w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900";
const btn =
  "rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50";
const primary =
  "rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";
const date = (iso: string) =>
  new Date(iso).toLocaleString("es-NI", {
    timeZone: "America/Managua",
    dateStyle: "medium",
    timeStyle: "short",
  });
const live = (t: TransferDTO) => !["RECIBIDO", "CANCELADO"].includes(t.status);

function Request({
  home,
  branches,
  incoming,
  onDone,
}: {
  home: string | null;
  branches: Branch[];
  incoming: boolean;
  onDone: (msg: string) => void;
}) {
  const [origin, setOrigin] = useState(incoming || !home ? "" : home);
  const [dest, setDest] = useState(incoming && home ? home : "");
  const [term, setTerm] = useState("");
  const [units, setUnits] = useState<Awaited<
    ReturnType<typeof findTransferUnits>
  > | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    let active = true;
    if (!origin) return;
    const timer = setTimeout(() => {
      findTransferUnits(origin, term)
        .then((rows) => {
          if (active) setUnits(rows);
        })
        .catch(() => {
          if (active)
            setError("No se pudo consultar el inventario. Intentá de nuevo.");
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [origin, term]);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError("");
    start(async () => {
      try {
        const result = await createTransfer({
          originBranchCode: origin,
          destinationBranchCode: dest,
          motorcycleUnitId: String(form.get("moto") ?? ""),
          reason: String(form.get("reason") ?? ""),
        });
        if (result.ok)
          onDone(
            "Solicitud " +
              result.transferNumber +
              " registrada. La sucursal de origen debe autorizar la extracción.",
          );
        else setError(result.error);
      } catch {
        setError(
          "No se pudo confirmar la operación. Revisá la bandeja antes de repetirla.",
        );
      }
    });
  }
  const options = (exclude: string) =>
    branches
      .filter((b) => b.code !== exclude)
      .map((b) => (
        <option key={b.code} value={b.code}>
          {b.name}
        </option>
      ));
  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 text-sm font-medium"
    >
      <h2 className="mb-4 text-lg font-bold">
        {incoming
          ? "Solicitar una moto para mi sucursal"
          : "Enviar una moto a otra sucursal"}
      </h2>
      <fieldset
        disabled={pending}
        className="grid min-w-0 gap-4 sm:grid-cols-2"
      >
        <label className="min-w-0">
          Origen
          <select
            required
            className={field}
            value={origin}
            disabled={!!home && !incoming}
            onChange={(e) => {
              setOrigin(e.target.value);
              setUnits(null);
              setTerm("");
              setError("");
            }}
          >
            <option value="">Elegí la sucursal</option>
            {options(dest)}
          </select>
        </label>
        <label className="min-w-0">
          Destino
          <select
            required
            className={field}
            value={dest}
            disabled={incoming}
            onChange={(e) => setDest(e.target.value)}
          >
            <option value="">Elegí la sucursal</option>
            {options(origin)}
          </select>
        </label>
        <label>
          Buscar moto
          <input
            className={field}
            disabled={!origin}
            value={term}
            placeholder="Modelo, color o chasis"
            onChange={(e) => {
              setTerm(e.target.value);
              setUnits(null);
              setError("");
            }}
          />
        </label>
        <label className="min-w-0">
          Moto disponible
          <select
            required
            name="moto"
            className={field}
            disabled={!units?.length}
          >
            <option value="">
              {!origin
                ? "Seleccioná el origen"
                : !units
                  ? "Consultando…"
                  : !units.length
                    ? "Sin motos disponibles"
                    : "Elegí una moto"}
            </option>
            {units?.slice(0, 50).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.year} {u.color} · {u.chassisNumber}
              </option>
            ))}
          </select>
          {units && units.length > 50 && (
            <small>Primeras 50 motos. Afiná la búsqueda para ver otras.</small>
          )}
        </label>
        <label className="sm:col-span-2">
          Motivo
          <input
            className={field}
            required
            name="reason"
            maxLength={500}
            placeholder="Ej. Reposición de inventario"
          />
        </label>
        {error && (
          <p role="alert" className="text-red-700">
            {error}
          </p>
        )}
        <div className="sm:col-span-2">
          <button className={primary} disabled={!units?.length || pending}>
            {pending ? "Registrando…" : "Registrar solicitud"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export function TransfersDbPanel({
  home,
  branches,
  canApprove,
  transfers,
}: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "out" | null>(null);
  const [filter, setFilter] = useState("Activos");
  const [q, setQ] = useState("");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState<{ id: string; label: string } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const own = (code: string | null) => home === null || code === home;
  const tabs = [
    "Activos",
    "Por autorizar",
    "Por despachar",
    "Por recibir",
    "Historial",
  ];
  const matches = (t: TransferDTO, tab: string) =>
    tab === "Activos"
      ? live(t)
      : tab === "Historial"
        ? !live(t)
        : tab === "Por recibir"
          ? own(t.destinationBranchCode) && t.status === "EN_TRANSITO"
          : own(t.originBranchCode) &&
            t.status === (tab === "Por autorizar" ? "PENDIENTE" : "APROBADO");
  const shown = transfers.filter(
    (t) =>
      matches(t, filter) &&
      [
        t.unitName,
        t.transferNumber,
        t.chassisNumber,
        t.originBranchName,
        t.destinationBranchName,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  function done(msg: string) {
    setMode(null);
    setConfirm(null);
    setMessage(msg);
    setError("");
    setFilter("Activos");
    setQ("");
    router.refresh();
  }
  function toggle(next: "in" | "out") {
    setMode(mode === next ? null : next);
    setMessage("");
    setConfirm(null);
  }
  return (
    <section className="space-y-5 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            {branches.find((b) => b.code === home)?.name ??
              "Todas las sucursales"}
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold">
            <ArrowRightLeft size={23} />
            Traslados de motos
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {home && canApprove && (
            <button className={primary} onClick={() => toggle("in")}>
              {mode === "in" ? "Cerrar solicitud" : "Solicitar moto"}
            </button>
          )}
          <button className={btn} onClick={() => toggle("out")}>
            {mode === "out" ? "Cerrar formulario" : "Enviar moto"}
          </button>
          <button
            className={btn}
            aria-label="Actualizar bandeja"
            onClick={() => router.refresh()}
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </header>
      {mode && (
        <Request
          key={mode}
          home={home}
          branches={branches}
          incoming={mode === "in"}
          onDone={done}
        />
      )}
      {message && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {tabs
          .filter((x) => canApprove || ["Activos", "Historial"].includes(x))
          .map((tab) => (
            <button
              key={tab}
              aria-pressed={filter === tab}
              onClick={() => {
                setFilter(tab);
                setConfirm(null);
              }}
              className={filter === tab ? primary : btn}
            >
              {tab} · {transfers.filter((t) => matches(t, tab)).length}
            </button>
          ))}
      </div>
      <input
        className={field}
        type="search"
        aria-label="Buscar traslado"
        placeholder="Buscar por orden, moto, chasis o sucursal"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {filter === "Historial" && <p className="text-sm text-slate-500">Hasta 200 órdenes cerradas, de la más reciente a la más antigua.</p>}
      {!shown.length && (
        <p className="rounded-xl border border-dashed p-8 text-center text-slate-500">
          Sin traslados para esta selección.
        </p>
      )}
      {shown.map((t) => {
        const origin = own(t.originBranchCode);
        const dest = own(t.destinationBranchCode);
        const step =
          t.status === "PENDIENTE" && origin
            ? { label: "Aceptar extracción", run: approveTransfer }
            : t.status === "APROBADO" && origin
              ? { label: "Confirmar despacho", run: dispatchTransfer }
              : t.status === "EN_TRANSITO" && dest
                ? { label: "Recibir moto", run: receiveTransfer }
                : null;
        const cancel =
          t.status === "PENDIENTE" && origin
            ? "Rechazar solicitud"
            : "Cancelar solicitud";
        const rejecting = confirm?.label === cancel;
        const actions = canApprove && live(t);
        const show = (label: string) => {
          setError("");
          setConfirm({ id: t.id, label });
        };
        return (
          <article
            key={t.id}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-500">
                {t.transferNumber} · {date(t.requestedAt)}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold">
                {t.statusLabel}
              </span>
            </div>
            <h2 className="break-words text-lg font-bold">
              {t.originBranchName} → {t.destinationBranchName}
            </h2>
            <p className="break-all font-medium">
              {t.unitName} · Chasis {t.chassisNumber}
            </p>
            <p className="break-words text-slate-600">
              {t.requestedByName} · {t.reason}
            </p>
            {t.notes && <p className="break-words">{t.notes}</p>}
            {(
              [
                [t.approvedAt, t.approvedByName, "Autorizó"],
                [t.dispatchedAt, t.dispatchedByName, "Despachó"],
                [t.receivedAt, t.receivedByName, "Recibió"],
                [t.cancelledAt, t.cancelledByName, "Canceló"],
              ] as const
            ).map(
              ([at, by, label]) =>
                at && (
                  <p key={label} className="text-xs text-slate-600">
                    {label} {by} · {date(at)}
                  </p>
                ),
            )}
            {live(t) && (!actions || !step) && (
              <p className="text-slate-600">
                {t.status === "EN_TRANSITO"
                  ? "Pendiente de recepción en destino."
                  : t.status === "PENDIENTE"
                    ? "Pendiente de autorización en origen."
                    : "Pendiente de despacho en origen."}
              </p>
            )}
            {actions && (
              <div className="flex flex-wrap gap-2">
                {step && (
                  <button
                    className={primary}
                    disabled={pending}
                    onClick={() => show(step.label)}
                  >
                    {step.label}
                  </button>
                )}
                {t.status !== "EN_TRANSITO" && (
                  <button
                    className={btn}
                    disabled={pending}
                    onClick={() => show(cancel)}
                  >
                    {cancel}
                  </button>
                )}
              </div>
            )}
            {actions &&
              confirm?.id === t.id &&
              (rejecting
                ? t.status !== "EN_TRANSITO"
                : step?.label === confirm.label) && (
                <form
                  className="space-y-3 rounded-xl bg-slate-50 p-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const notes = String(
                      new FormData(e.currentTarget).get("notes") ?? "",
                    );
                    const action = rejecting ? cancelTransfer : step?.run;
                    if (!action) return;
                    start(async () => {
                      try {
                        const r = await action({ transferId: t.id, notes });
                        if (r.ok)
                          done(
                            t.transferNumber +
                              " · " +
                              (rejecting
                                ? "Solicitud cancelada"
                                : t.status === "PENDIENTE"
                                  ? "Extracción autorizada"
                                  : t.status === "APROBADO"
                                    ? "Moto en tránsito"
                                    : "Moto recibida y disponible en destino"),
                          );
                        else {
                          setError(r.error);
                          router.refresh();
                        }
                      } catch {
                        setError("Revisá la conexión y actualizá la bandeja.");
                      }
                    });
                  }}
                >
                  {rejecting ? (
                    <label>
                      Motivo de la decisión
                      <input
                        name="notes"
                        className={field}
                        maxLength={500}
                        required
                      />
                    </label>
                  ) : (
                    <p className="break-words">
                      {t.status === "PENDIENTE"
                        ? "La moto quedará apartada para este traslado."
                        : t.status === "APROBADO"
                          ? "Confirmá solo cuando la moto salga de la sucursal."
                          : "Verificá que recibiste físicamente la moto."}{" "}
                      Chasis {t.chassisNumber}
                    </p>
                  )}
                  {error && (
                    <p role="alert" className="text-red-700">
                      {error}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button className={primary} disabled={pending}>
                      Confirmar
                    </button>
                    <button
                      type="button"
                      className={btn}
                      disabled={pending}
                      onClick={() => setConfirm(null)}
                    >
                      Volver
                    </button>
                  </div>
                </form>
              )}
          </article>
        );
      })}
    </section>
  );
}
