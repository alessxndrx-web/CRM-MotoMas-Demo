"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Database, MessageCircle, UserPlus, Users } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ListPagination } from "@/features/operations/components/list-pagination";
import { ListSearchBar } from "@/features/operations/components/list-search-bar";
import { Notice } from "@/components/ui/feedback";
import { Field, FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { IdentityResolutionPanel } from "@/features/operations/components/identity-resolution-panel";
import {
  PrimarySectionBadge,
  PrimarySectionDescription,
  SectionUnavailableNotice,
} from "@/features/operations/components/legacy-section-divider";
import { LenderPicker } from "./lender-picker";
import {validLenders} from "@/server/crm/lenders";
import {extras,formatId,type Extra} from "@/server/crm/commercial";
import { assignCustomerAction, createCustomerAction } from "@/server/crm/actions";
import type { CustomerDTO, IdentityResolutionNeeded } from "@/server/crm/shared";
import type { WhatsAppConversationDTO } from "@/server/whatsapp/shared";

/**
 * Database-backed customers section for `/panel/clientes`.
 *
 * Patch CRM-QA1 — **la asignación de cartera y el alta, que no existían.**
 *
 * La QA reportó «no hay opción de asignar clientes». No era una pantalla
 * escondida: `Customer` no tenía a quién estar asignado. La columna
 * `assigned_seller_id` y sus dos campos de auditoría nacen en este parche, y el
 * desplegable de abajo es lo que las escribe.
 *
 * `createCustomerAction` sí existía —completa, validada y con deduplicación por
 * teléfono y cédula— **sin un solo llamador desde 3.1B**. Aquí tiene el suyo.
 *
 * ## Reasignar no reescribe la historia
 *
 * Cambiar el vendedor de un cliente no toca ni uno de sus leads, expedientes,
 * reservas o ventas: cada uno conserva el vendedor que tuvo cuando ocurrió. Lo
 * que cambia es quién lo atiende a partir de ahora.
 *
 * ## La sucursal del alta (Patch CRM-INT1)
 *
 * El campo «Sucursal» está siempre a la vista: un rol global la elige entre las
 * sucursales activas de la base, y cualquier otro ve la suya, escrita, porque
 * es donde el servidor va a guardar al cliente. Antes el campo sólo existía
 * para los roles globales y el formulario, sin nada que mostrar, enviaba la
 * sucursal del primer cliente de la lista — o nada.
 */

export type CustomerSellerOption = {
  id: string;
  name: string;
  branchCode: string | null;
};

export function CustomersDbPanel({
  branches,
  canAssign,
  canChooseBranch,
  conversations,
  customers,
  dbConfigured,
  homeBranch,
  page,
  pageSize,
  total,
  scopeLabel,
  sellers,
}: {
  /** Sucursales activas de la base. Vacío salvo para un rol global. */
  branches: Array<{ code: string; name: string }>;
  canAssign: boolean;
  /** Patch CRM-INT1 — sólo un rol global elige la sucursal del cliente. */
  canChooseBranch: boolean;
  /**
   * Patch CRM-INT1 — la sucursal de un rol de sucursal, que es donde queda el
   * cliente. Nula para un rol global, o para un usuario sin sucursal (y
   * entonces el formulario lo dice en lugar de fallar al guardar).
   */
  homeBranch: { code: string; name: string } | null;
  /** Hilos de WhatsApp por teléfono, ya cargados por el servidor. */
  conversations: Record<string, WhatsAppConversationDTO>;
  customers: CustomerDTO[];
  dbConfigured: boolean;
  /** Patch CRM-AUD2 — paginación de servidor. */
  page: number;
  pageSize: number;
  total: number;
  scopeLabel: string;
  sellers: CustomerSellerOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [extra,setExtra]=useState<Extra>({})
  const [foreign,setForeign]=useState(false)
  const [requestId,setRequestId]=useState("")
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [cedula, setCedula] = useState("");
  const [correo, setCorreo] = useState("");
  const [branchCode, setBranchCode] = useState("");
  const [newSellerId, setNewSellerId] = useState("");
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [resolution, setResolution] = useState<IdentityResolutionNeeded | null>(null);

  // La sucursal en la que va a quedar el cliente, tal y como la resolverá el
  // servidor: la elegida por un rol global o la propia de cualquier otro.
  const targetBranch = canChooseBranch ? branchCode : (homeBranch?.code ?? "");
  const phoneDigits = telefono.replace(/\D/g, "");
  const emailInvalid =
    correo.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim());
  const createBlocked = !canChooseBranch && !homeBranch;
  const canSubmit =
    !pending &&
    !createBlocked &&
    validLenders(extra.lender) &&
    nombre.trim() !== "" &&
    phoneDigits.length >= 8 &&
    !emailInvalid &&
    targetBranch !== "";
  const newCustomerSellers = sellers.filter(
    (seller) => seller.branchCode === targetBranch,
  );

  function assign(customerId: string, sellerId: string) {
    setError("");
    setMessage("");
    setPendingId(customerId);
    startTransition(async () => {
      const result = await assignCustomerAction({ customerId, sellerId });
      if (!result.ok) setError(result.error);
      setPendingId(null);
      router.refresh();
    });
  }

  function submitCreate(confirmarNuevo = false) {
    if (!canSubmit) return;
    setError("");
    setMessage("");
    setCreatedId(null);
    const key=requestId || crypto.randomUUID()
    setRequestId(key)
    startTransition(async () => {
      const result = await createCustomerAction({
        requestId:key,...extra,foreignId:foreign?cedula:undefined,
        confirmarNuevo,
        nombre,
        telefono,
        cedula: foreign?null:cedula || null,
        correo: correo || null,
        // Patch CRM-INT1. Un rol de sucursal no envía sucursal: el servidor
        // usa la suya. Antes se enviaba la del primer cliente de la lista, y
        // un vendedor sin clientes enviaba la cadena vacía.
        branchCode: canChooseBranch ? branchCode : null,
        vendedorId: canAssign ? newSellerId || null : null,
      });
      if (!result.ok) {
        // Patch CRM-INT2. Un teléfono compartido no es un error: es una
        // pregunta. Se enseñan las candidatas y la persona decide.
        setResolution(result.resolution ?? null);
        if (!result.resolution) setError(result.error);
        return;
      }
      setResolution(null);
      setCreatedId(result.customerId);
      setMessage(
        result.deduped
          ? `Ese contacto ya existía en ${result.branchName}: se reutilizó el cliente registrado.`
          : `Cliente registrado en ${result.branchName}.`,
      );
      setRequestId("")
      if(result.deduped)return
      setExtra({})
      setForeign(false)
      setNombre("");
      setTelefono("");
      setCedula("");
      setCorreo("");
      setNewSellerId("");
      router.push("/panel/clientes/"+result.customerId);
    });
  }

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <PrimarySectionBadge
            businessLabel="Clientes · Historial comercial"
            technicalLabel="Clientes · Base de datos (fuente principal)"
          />
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
            {scopeLabel}
          </span>
        </div>
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
          <Database className="h-5 w-5" />
        </div>
      </div>

      <PrimarySectionDescription
        businessText="Tu cartera de clientes. Quien supervisa puede repartirla entre el equipo; reasignar no altera las ventas ni los expedientes ya registrados."
        technicalText="Clientes respaldados por PostgreSQL, con vendedor asignado y su
        rastro de auditoría. La reasignación escribe sólo el puntero de cartera."
      />

      {!dbConfigured ? (
        <SectionUnavailableNotice
          businessText="Esta sección aún no está disponible."
          technicalText={
            <>
              Esta sección requiere <code>DATABASE_URL</code> configurado.
            </>
          }
        />
      ) : (
        <>
          <div className="mt-5">
            {showForm ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <FormSection
                  description="Si la cédula ya está registrada, se reutiliza ese cliente. Si sólo coincide el teléfono, verás las coincidencias para decidir si es la misma persona."
                  title="Registrar cliente"
                >
                  <Field label="Nombre" required>
                    <Input
                      autoComplete="name"
                      onChange={(event) => setNombre(event.target.value)}
                      value={nombre}
                    />
                  </Field>
                  <Field
                    error={
                      telefono.trim() && phoneDigits.length < 8
                        ? "El teléfono debe tener al menos 8 dígitos."
                        : undefined
                    }
                    hint="Al menos 8 dígitos"
                    label="Teléfono"
                    required
                  >
                    <Input
                      autoComplete="tel" inputMode="tel"
                      onChange={(event) => setTelefono(event.target.value)}
                      value={telefono}
                    />
                  </Field>
                  <Field label="Identificación">
                    <Select value={foreign?"ext":"ni"} onChange={e=>{setForeign(e.target.value==="ext");setCedula("")}}>
                      <option value="ni">Cédula nicaragüense</option><option value="ext">Documento extranjero</option>
                    </Select>
                    <Input aria-label="Número de identificación" placeholder={foreign?"Documento":"XXX-XXXXXX-XXXXL"} onBlur={()=>{if(!foreign)setCedula(formatId(cedula))}}
                      onChange={(event) => setCedula(event.target.value)}
                      value={cedula}
                    />
                  </Field>
                  <Field
                    error={emailInvalid ? "Revisa el formato del correo." : undefined}
                    label="Correo"
                  >
                    <Input
                      onChange={(event) => setCorreo(event.target.value)}
                      type="email"
                      value={correo}
                    />
                  </Field>
                  {canChooseBranch ? (
                    <Field
                      hint="Sólo sucursales activas."
                      label="Sucursal del cliente"
                      required
                    >
                      <Select
                        onChange={(event) => {
                          setBranchCode(event.target.value);
                          setNewSellerId("");
                        }}
                        value={branchCode}
                      >
                        <option value="">Selecciona una sucursal</option>
                        {branches.map((branch) => (
                          <option key={branch.code} value={branch.code}>
                            {branch.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : homeBranch ? (
                    <Field
                      hint="El cliente queda en tu sucursal. Para moverlo a otra, un gerente puede cambiarla desde su ficha."
                      label="Sucursal del cliente"
                    >
                      <Input disabled readOnly value={homeBranch.name} />
                    </Field>
                  ) : null}
                  {canAssign ? (
                    <Field
                      hint={
                        targetBranch
                          ? "Opcional. También puedes repartirlo después desde la lista."
                          : "Elige primero la sucursal."
                      }
                      label="Vendedor que lo atiende"
                    >
                      <Select
                        disabled={!targetBranch}
                        onChange={(event) => setNewSellerId(event.target.value)}
                        value={newSellerId}
                      >
                        <option value="">
                          {canChooseBranch ? "Sin asignar" : "Sin elegir"}
                        </option>
                        {newCustomerSellers.map((seller) => (
                          <option key={seller.id} value={seller.id}>
                            {seller.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  ) : null}
                  {Object.entries(extras).map(([key,label])=>key==="lender"?
                    <LenderPicker key={key} required disabled={pending} value={extra.lender}
                      onChange={lender=>setExtra(prev=>({...prev,lender}))}/>:
                    <Field key={key} label={label}>
                    <Input autoComplete={key==="address"?"street-address":"off"} maxLength={500} value={extra[key as keyof Extra]??""} onChange={e=>setExtra({...extra,[key]:e.target.value})}/>
                  </Field>)}
                </FormSection>
                {createBlocked ? (
                  <div className="mt-4">
                    <Notice tone="danger" title="No puedes registrar clientes todavía">
                      Tu usuario no tiene una sucursal asignada. Pide al
                      Administrador que te asigne una en Configuración.
                    </Notice>
                  </div>
                ) : null}
                {resolution ? (
                  <div className="mt-4">
                    <IdentityResolutionPanel
                      linkLabel="Abrir su ficha"
                      onCreateNew={() => submitCreate(true)}
                      onLink={(customerId) => router.push(`/panel/clientes/${customerId}`)}
                      pending={pending}
                      resolution={resolution}
                    />
                  </div>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={!canSubmit} onClick={() => submitCreate()}>
                    {pending ? "Guardando…" : "Guardar cliente"}
                  </Button>
                  <Button onClick={() => setShowForm(false)} variant="secondary">
                    Cerrar
                  </Button>
                </div>
              </div>
            ) : (
              <Button onClick={() => setShowForm(true)} size="sm">
                <UserPlus aria-hidden className="h-4 w-4" />
                Registrar cliente
              </Button>
            )}
          </div>

          {error ? (
            <div className="mt-4">
              <Notice tone="danger">{error}</Notice>
            </div>
          ) : null}
          {message ? (
            <div className="mt-4">
              <Notice tone="success">
                {message}{" "}
                {createdId ? (
                  <Link
                    className="font-semibold underline"
                    href={`/panel/clientes/${createdId}`}
                  >
                    Abrir su ficha para crear el expediente
                  </Link>
                ) : null}
              </Notice>
            </div>
          ) : null}

          <div className="mt-5">
            <ListSearchBar
              placeholder="Buscar por nombre, teléfono, cédula o correo"
            />
          </div>

          <div className="mt-5 overflow-x-auto">
            <div className="min-w-[900px] overflow-hidden rounded-xl border border-slate-200">
              <div className="grid grid-cols-[1.4fr_1fr_1fr_1.2fr_auto] border-b border-slate-200 bg-slate-50 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <div>Cliente</div>
                <div>Cédula</div>
                <div>Sucursal</div>
                <div>Vendedor asignado</div>
                <div className="text-right">WhatsApp</div>
              </div>

              {customers.length ? (
                customers.map((customer) => {
                  const rowPending = pending && pendingId === customer.id;
                  const branchSellers = sellers.filter(
                    (seller) => seller.branchCode === customer.branchCode,
                  );
                  return (
                    <div
                      className="grid grid-cols-[1.4fr_1fr_1fr_1.2fr_auto] items-center gap-3 border-b border-slate-100 px-5 py-4 last:border-b-0"
                      key={customer.id}
                    >
                      <div className="min-w-0">
                        {/*
                          * Patch CRM-AUD2. El nombre abre la ficha comercial:
                          * es el gesto que la gente ya intenta en una lista.
                          */}
                        <Link
                          className="sb-focus block truncate rounded font-semibold text-slate-900 hover:text-blue-700"
                          href={`/panel/clientes/${customer.id}`}
                        >
                          {customer.name}
                        </Link>
                        <div className="mt-1 truncate text-xs text-slate-500">
                          {customer.phone}
                          {customer.email ? ` · ${customer.email}` : ""}
                        </div>
                      </div>
                      <div className="truncate text-sm text-slate-500">
                        {customer.cedula ?? "No registrada"}
                      </div>
                      <div className="truncate text-sm text-slate-500">
                        {customer.branchName}
                      </div>
                      <div className="min-w-0">
                        {canAssign ? (
                          <>
                            <Select
                              disabled={rowPending || !branchSellers.length}
                              onChange={(event) =>
                                assign(customer.id, event.target.value)
                              }
                              size="sm"
                              value={customer.assignedSellerId ?? ""}
                            >
                              <option value="">
                                {branchSellers.length
                                  ? "Sin asignar"
                                  : "Sin vendedores en la sucursal"}
                              </option>
                              {branchSellers.map((seller) => (
                                <option key={seller.id} value={seller.id}>
                                  {seller.name}
                                </option>
                              ))}
                            </Select>
                            {customer.assignedAt ? (
                              <p className="mt-1 truncate text-xs text-slate-400">
                                {customer.assignedByName
                                  ? `Por ${customer.assignedByName} · `
                                  : ""}
                                {new Date(customer.assignedAt).toLocaleDateString(
                                  "es-NI",
                                )}
                              </p>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-sm text-slate-500">
                            {customer.assignedSellerName ?? "Sin asignar"}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          aria-label="Abrir conversación" onClick={() => router.push("/panel/clientes/"+customer.id+"#chat")}
                          size="sm"
                          variant="secondary"
                        >
                          <MessageCircle aria-hidden className="h-4 w-4" />
                          {(conversations[customer.phone]?.messages.length ?? 0) || ""}
                        </Button>
                        <Link href={`/panel/clientes/${customer.id}`}>
                          <Button size="sm" variant="ghost">
                            Ver ficha
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })
              ) : (
                <EmptyState
                  description="Registra uno con el botón de arriba, o conviértelo desde un lead."
                  icon={Users}
                  title="Aún no hay clientes en tu alcance"
                />
              )}
            </div>
            <ListPagination
              label="clientes"
              page={page}
              pageSize={pageSize}
              total={total}
            />
          </div>
        </>
      )}

    </Card>
  );
}
