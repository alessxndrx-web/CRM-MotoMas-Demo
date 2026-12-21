"use server";

import {
  commercialUnitFree,
  lockUnit,
  liveTransfer,
  transferable,
} from "@/server/operations/unit-lock";
import { addMovement } from "@/server/operations/use-cases/unit-movement";
import { deliverSaleInTransaction } from "@/server/operations/use-cases/deliver-sale";
import { confirmSaleTerms, processMotorcycleSaleFinance, type SaleFinancialInput } from "@/server/operations/use-cases/sale-finance";
import { autoPostingMode } from "@/server/finance/automation/mode";
import { isFinancialRuleError } from "@/server/finance/errors";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";

import {
  canAccessBranch,
  canApproveTransfers,
  canManageReservations,
  canManageSales,
  canRegisterSales,
  canReviewReservationPaymentProofs,
  canManageTransfers,
  getOperationsScopeForUser,
} from "@/server/auth/access";
import { getCurrentUserSession } from "@/server/auth/context";
import { GLOBAL_BRANCH_ID } from "@/server/auth/roles";
import { getPrisma, isDatabaseConfigured } from "@/server/db/prisma";
import {
  notifyUsers,
  resolveProofReviewers,
} from "@/server/notifications/service";
import { notify } from "@/server/payments/service";
import {
  isReservationPaymentMethod,
  isSaleTypeValue,
} from "@/server/operations/shared";
import {
  parseAmountInput,
  isSupportedCurrency,
} from "@/server/payments/shared";
import {
  readStoredFileAsDataUri,
  storeUploadedFile,
} from "@/server/storage/service";
import { RECEIPT_MIME_TYPES } from "@/server/storage/shared";

/**
 * Server-side operations write actions (Patch 3.2B): reservations, sales and
 * transfers. Every action re-checks the session role/branch scope; authorization
 * is enforced here, not in the UI. Multi-write flows run inside Prisma
 * transactions so unit status, movement history and the operation row stay
 * consistent.
 *
 * These actions never touch Caja, Contabilidad or the public portal, never
 * expose costs, and never create a MotorcycleUnit (units come only from
 * inventory ingress). Customer and MotorcycleUnit stay separate: reservations
 * and sales link them at the transaction level, never inside the unit record.
 */

const DB_REQUIRED =
  "Esta acción requiere una base de datos configurada (DATABASE_URL).";
const NO_SESSION = "Sesión no válida.";
const NO_PERMISSION = "No tienes permiso para esta operación.";

export type OperationActionResult = { ok: true } | { ok: false; error: string };

function sessionBranchCode(branchId: string): string | null {
  return branchId === GLOBAL_BRANCH_ID ? null : branchId;
}

function generateCode(prefix: string): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto
    .randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase();
  return `${prefix}-${date}-${suffix}`;
}

/**
 * A Seller may only act on customers linked to them. Admin/Manager pass through.
 *
 * Patch CRM-AUD1 — **la cartera asignada cuenta como vínculo.**
 *
 * Esta comprobación reconocía dos vías: un lead del vendedor, o un expediente
 * suyo. CRM-QA1 añadió una tercera —`Customer.assignedSellerId`, el reparto de
 * cartera— y actualizó el lado de **lectura** (`listCustomers` la incluye en su
 * alcance personal) sin tocar el de **escritura**, que es este.
 *
 * El resultado era una contradicción que el vendedor sufría de frente: su líder
 * le asignaba un cliente, el cliente aparecía en su lista, y al intentar
 * reservarle una moto el servidor respondía «Solo puedes reservar para tus
 * clientes o expedientes». Un cliente que se ve y no se puede trabajar.
 *
 * Las tres vías son la misma pregunta —¿este cliente es de este vendedor?— y
 * ahora se responden en el mismo sitio.
 */
async function sellerOwnsCustomer(
  userId: string,
  customerId: string,
  customerFileId: string | null,
): Promise<boolean> {
  const prisma = getPrisma();
  if (customerFileId) {
    const file = await prisma.customerFile.findUnique({
      where: { id: customerFileId },
    });
    if (file && file.sellerId === userId && file.customerId === customerId) {
      return true;
    }
  }
  const link = await prisma.customer.findFirst({
    where: {
      id: customerId,
      OR: [
        { assignedSellerId: userId },
        {
          leads: {
            some: {
              OR: [{ assignedSellerId: userId }, { createdById: userId }],
            },
          },
        },
        { customerFiles: { some: { sellerId: userId } } },
      ],
    },
    select: { id: true },
  });
  return Boolean(link);
}

// --- Reservations --------------------------------------------------------

export type CreateReservationResult =
  | { ok: true; reservationId: string; reservationNumber: string }
  | { ok: false; error: string };

export async function createReservation(input: {
  customerId: string;
  motorcycleUnitId: string;
  customerFileId?: string | null;
  notes?: string | null;
}): Promise<CreateReservationResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canManageReservations(session.roleEnum)) {
    return { ok: false, error: NO_PERMISSION };
  }
  if (!input.customerId) return { ok: false, error: "Selecciona un cliente." };
  if (!input.motorcycleUnitId) {
    return { ok: false, error: "Selecciona una unidad." };
  }

  const actorBranch = sessionBranchCode(session.branchId);
  const fileId = input.customerFileId?.trim() || null;

  try {
    const prisma = getPrisma();

    const unit = await prisma.motorcycleUnit.findUnique({
      where: { id: input.motorcycleUnitId },
      include: { branch: true },
    });
    if (!unit) return { ok: false, error: "La unidad no existe." };
    if (!canAccessBranch(session.roleEnum, actorBranch, unit.branch.code)) {
      return { ok: false, error: "La unidad no pertenece a tu sucursal." };
    }
    if (unit.status !== "AVAILABLE") {
      return {
        ok: false,
        error: "Solo puedes reservar una unidad disponible.",
      };
    }

    const customer = await prisma.customer.findUnique({
      where: { id: input.customerId },
    });
    if (!customer) return { ok: false, error: "El cliente no existe." };

    if (fileId) {
      const file = await prisma.customerFile.findUnique({
        where: { id: fileId },
      });
      if (!file || file.customerId !== input.customerId) {
        return { ok: false, error: "El expediente no corresponde al cliente." };
      }
    }

    if (
      session.roleEnum === "VENDEDOR" &&
      !(await sellerOwnsCustomer(session.uid, input.customerId, fileId))
    ) {
      return {
        ok: false,
        error: "Solo puedes reservar para tus clientes o expedientes.",
      };
    }

    // Esta lectura se conserva **sólo para producir el mensaje legible**. La
    // garantía real es el único sobre `active_unit_lock`, más abajo: entre este
    // `findFirst` y el `create` cabe otra transacción, y bajo READ COMMITTED las
    // dos leerían "libre".
    const liveReservation = await prisma.reservation.findFirst({
      where: {
        motorcycleUnitId: unit.id,
        status: { in: ["PENDIENTE_PAGO", "ACTIVA"] },
      },
      select: { id: true },
    });
    if (liveReservation) {
      return { ok: false, error: "La unidad ya tiene una reserva en curso." };
    }

    const reservationNumber = generateCode("RES");

    // **La reserva nace PENDIENTE_PAGO y la unidad NO se bloquea.**
    //
    // La regla de negocio es que no se aparta una moto sin comprobante de pago,
    // y el comprobante llega después de pedirla. Lo que sí se toma desde ya es el
    // candado: `activeUnitLock` guarda la unidad, así que nadie más puede abrir
    // una segunda solicitud sobre la misma moto mientras ésta siga viva.
    //
    // No hay movimiento de inventario todavía: nada se ha movido. El movimiento
    // RESERVA se escribe cuando el pago se acredita.
    const created = await prisma.$transaction(async (tx) => {
      if (!(await commercialUnitFree(tx, unit))) return null;
      return tx.reservation.create({
        data: {
          reservationNumber,
          customerId: input.customerId,
          customerFileId: fileId,
          motorcycleUnitId: unit.id,
          branchId: unit.branchId,
          sellerId: session.uid,
          status: "PENDIENTE_PAGO",
          activeUnitLock: unit.id,
          notes: input.notes?.trim() || null,
        },
      });
    });
    if (!created)
      return {
        ok: false,
        error: "La moto cambió de estado o tiene un traslado autorizado.",
      };
    revalidatePath("/panel/reservas");
    return {
      ok: true,
      reservationId: created.id,
      reservationNumber,
    };
  } catch (error) {
    // El choque con `reservations_active_unit_lock_key` es la carrera que el
    // `findFirst` de arriba no puede cerrar: otro usuario tomó la unidad entre
    // aquella lectura y esta escritura. Mensaje idéntico, porque para quien
    // reserva es la misma situación.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { ok: false, error: "La unidad ya tiene una reserva en curso." };
    }
    return { ok: false, error: "No se pudo crear la reserva." };
  }
}

const UNIT_UNAVAILABLE = "UNIT_UNAVAILABLE";
const UNIT_UNAVAILABLE_MESSAGE =
  "La unidad ya no está disponible. Cancela la reserva y elige otra.";

/**
 * Patch CRM-INT1 — aparta la unidad de una reserva PENDIENTE_PAGO, dentro de
 * la transacción de quien la llama.
 *
 * Patch CRM-INT3 — **la llama un único camino: la verificación de un
 * comprobante** (`reviewReservationPaymentProof`), venga del panel o del
 * portal. Hasta CRM-INT3 también la llamaba la subida del panel, de modo que
 * una foto que nadie había mirado apartaba la moto. La confirmación firmada de
 * la pasarela aparta por su cuenta en `src/server/payments/service.ts`.
 *
 * La unidad se toma con un `updateMany` condicionado a AVAILABLE: si otra
 * operación la movió entre la lectura y la escritura, no se pisa, y la
 * transacción entera se deshace.
 */
async function reserveUnitInTransaction(
  tx: Prisma.TransactionClient,
  reservation: {
    id: string;
    reservationNumber: string;
    motorcycleUnitId: string;
    branchId: string;
    customerId: string;
  },
  actorUserId: string,
  movementReason: string,
  movementNotes: string | null,
): Promise<void> {
  const taken = await tx.motorcycleUnit.updateMany({
    where: { id: reservation.motorcycleUnitId, status: "AVAILABLE" },
    data: { status: "RESERVED" },
  });
  if (taken.count === 0) throw new Error(UNIT_UNAVAILABLE);

  await tx.reservation.update({
    where: { id: reservation.id },
    data: {
      status: "ACTIVA",
      confirmedAt: new Date(),
      activeUnitLock: reservation.motorcycleUnitId,
    },
  });
  await addMovement(tx, {
    unitId: reservation.motorcycleUnitId,
    branchId: reservation.branchId,
    type: "RESERVA",
    reason: movementReason,
    notes: movementNotes,
    userId: actorUserId,
  });
  // Patch CRM-INT1. El texto decía «Registramos tu pago». Un comprobante es una
  // evidencia, no dinero recibido: lo que se le puede decir al cliente es que
  // la unidad quedó apartada.
  await notify(tx, {
    customerId: reservation.customerId,
    reservationId: reservation.id,
    kind: "RESERVA_CONFIRMADA",
    title: "Tu unidad está apartada",
    body: `Apartamos la unidad de tu reserva ${reservation.reservationNumber}.`,
  });
}

/**
 * Patch CRM-QA1 — el equipo adjunta el comprobante que el cliente le entregó.
 *
 * Patch CRM-INT3 — **subir no aparta la unidad ni activa la reserva.** CRM-QA1
 * lo hacía aquí mismo: la QA pidió «no se reserva sin comprobante» y la
 * implementación entendió «subir el comprobante reserva». Eso dejaba una moto
 * retenida por una foto que nadie había verificado, mientras que el mismo
 * comprobante enviado por el cliente (CRM-INT1) no apartaba nada: dos reglas
 * para la misma evidencia. Ahora las dos son iguales: el comprobante nace
 * `PENDIENTE_REVISION`, la reserva sigue `PENDIENTE_PAGO` y la unidad
 * disponible, y **sólo la verificación** (`reviewReservationPaymentProof`, de
 * Líder, Gerente o Administrador de la sucursal) la activa y aparta la moto.
 * La única excepción documentada sigue siendo la pasarela, cuya confirmación
 * está firmada por el proveedor.
 *
 * Las reservas que ya se activaron con la regla anterior no se tocan: siguen
 * ACTIVA con su comprobante pendiente, y verificarlo o rechazarlo funciona
 * igual que antes (rechazar libera la unidad).
 *
 * Patch CRM-INT1 — **se puede volver a subir después de un rechazo.** Antes la
 * reserva admitía un único comprobante: rechazado, la devolvía a PENDIENTE_PAGO
 * y cualquier intento nuevo respondía «ya tiene un comprobante». Ahora lo que
 * bloquea es tener uno **pendiente de revisión o aprobado**; los rechazados
 * quedan como historia.
 */
export async function uploadReservationPaymentProof(input: {
  reservationId: string;
  file: File;
  monto?: string | null;
  moneda?: string | null;
  metodo?: string | null;
  referencia?: string | null;
  notas?: string | null;
}): Promise<OperationActionResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canManageReservations(session.roleEnum)) {
    return { ok: false, error: NO_PERMISSION };
  }

  const method = (input.metodo ?? "TRANSFERENCIA").trim().toUpperCase();
  if (!isReservationPaymentMethod(method)) {
    return { ok: false, error: "Selecciona una forma de pago válida." };
  }

  let amount: string | null = null;
  if (input.monto?.trim()) {
    amount = parseAmountInput(input.monto);
    if (!amount) {
      return { ok: false, error: "El monto del comprobante no es válido." };
    }
  }
  const currency = (input.moneda ?? "NIO").trim().toUpperCase();
  if (!isSupportedCurrency(currency)) {
    return { ok: false, error: "Selecciona una moneda válida (NIO o USD)." };
  }

  const actorBranch = sessionBranchCode(session.branchId);

  try {
    const prisma = getPrisma();
    const reservation = await prisma.reservation.findUnique({
      where: { id: input.reservationId },
      include: {
        branch: true,
        motorcycleUnit: true,
        paymentProofs: {
          where: { status: { in: ["PENDIENTE_REVISION", "APROBADO"] } },
          select: { status: true },
        },
      },
    });
    if (!reservation) return { ok: false, error: "La reserva no existe." };
    if (
      !scopeAllows(session.roleEnum, actorBranch, session.uid, {
        branchCode: reservation.branch.code,
        sellerId: reservation.sellerId,
      })
    ) {
      return { ok: false, error: "Esta reserva no está dentro de tu alcance." };
    }
    if (reservation.status !== "PENDIENTE_PAGO") {
      return {
        ok: false,
        error:
          "Solo puedes adjuntar el comprobante de una reserva pendiente de pago.",
      };
    }
    if (reservation.paymentProofs.length) {
      return {
        ok: false,
        error:
          "Esta reserva ya tiene un comprobante pendiente de revisión. Revísalo antes de subir otro.",
      };
    }
    if (reservation.motorcycleUnit.status !== "AVAILABLE") {
      return { ok: false, error: UNIT_UNAVAILABLE_MESSAGE };
    }

    // Los bytes se validan ANTES de abrir la transacción: leer y comprobar un
    // archivo de megabytes con una transacción abierta la mantendría viva
    // sosteniendo cerrojos mientras no se decide nada.
    const stored = await storeUploadedFile({
      file: input.file,
      allowedMimeTypes: RECEIPT_MIME_TYPES,
      branchId: reservation.branchId,
      uploadedById: session.uid,
    });
    if (!stored.ok) return { ok: false, error: stored.error };

    await prisma.$transaction(async (tx) => {
      await tx.reservationPaymentProof.create({
        data: {
          reservationId: reservation.id,
          storedFileId: stored.storedFileId,
          source: "PANEL",
          amount: amount ? new Prisma.Decimal(amount) : null,
          currency: amount ? currency : null,
          method,
          reference: input.referencia?.trim()?.slice(0, 120) || null,
          notes: input.notas?.trim()?.slice(0, 500) || null,
          status: "PENDIENTE_REVISION",
          uploadedById: session.uid,
        },
      });
      // Patch CRM-AUD2. Quien puede revisarlo en esa sucursal tiene que
      // enterarse sin entrar a buscarlo: desde CRM-INT3 la moto no se aparta
      // hasta que alguien lo verifique.
      await notifyUsers(tx, {
        userIds: await resolveProofReviewers(tx, reservation.branchId),
        exceptUserId: session.uid,
        kind: "COMPROBANTE_POR_REVISAR",
        title: "Comprobante de pago por revisar",
        body: `Reserva ${reservation.reservationNumber} · ${reservation.motorcycleUnit.name}`,
        reservationId: reservation.id,
      });
    });

    revalidatePath("/panel/reservas");
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === UNIT_UNAVAILABLE) {
      return { ok: false, error: UNIT_UNAVAILABLE_MESSAGE };
    }
    return { ok: false, error: "No se pudo registrar el comprobante." };
  }
}

/**
 * Patch CRM-AUD1 — **devuelve la imagen del comprobante.**
 *
 * Sin esto, `reviewReservationPaymentProof` era una decisión a ciegas: la
 * pantalla mostraba el nombre del archivo, su tamaño y quién lo subió, y pedía
 * «Aprobar» o «Rechazar» un comprobante que **nadie podía mirar**. Aprobar
 * libera una moto y rechazar se la quita a un cliente; las dos son decisiones de
 * negocio que exigen ver la prueba.
 *
 * Autoriza con el mismo alcance que el resto de acciones de la reserva, y el
 * contenido sale como `data:` URI porque no hay —ni debe haber— una ruta HTTP
 * pública a un comprobante de pago.
 *
 * Patch CRM-INT1 — una reserva puede tener varios comprobantes (los rechazados
 * se conservan). Sin `proofId` se devuelve el más reciente; con él, ése, y sólo
 * si pertenece a esta reserva.
 */
export async function readReservationPaymentProof(input: {
  reservationId: string;
  proofId?: string | null;
}): Promise<
  { ok: true; dataUri: string; fileName: string } | { ok: false; error: string }
> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canManageReservations(session.roleEnum)) {
    return { ok: false, error: NO_PERMISSION };
  }

  const actorBranch = sessionBranchCode(session.branchId);

  try {
    const prisma = getPrisma();
    const reservation = await prisma.reservation.findUnique({
      where: { id: input.reservationId },
      include: {
        branch: true,
        paymentProofs: {
          where: input.proofId ? { id: input.proofId } : undefined,
          include: { storedFile: { select: { originalName: true } } },
          orderBy: { uploadedAt: "desc" },
          take: 1,
        },
      },
    });
    const proof = reservation?.paymentProofs[0];
    // Mismo error para «no existe», «no es tuya» y «no tiene comprobante»: un
    // identificador ajeno no debe servir para averiguar cuál de las tres es.
    if (!reservation || !proof) {
      return { ok: false, error: "Esta reserva no tiene comprobante." };
    }
    if (
      !scopeAllows(session.roleEnum, actorBranch, session.uid, {
        branchCode: reservation.branch.code,
        sellerId: reservation.sellerId,
      })
    ) {
      return { ok: false, error: "Esta reserva no tiene comprobante." };
    }

    const dataUri = await readStoredFileAsDataUri(proof.storedFileId);
    if (!dataUri)
      return { ok: false, error: "No se pudo leer el comprobante." };
    return {
      ok: true,
      dataUri,
      fileName: proof.storedFile?.originalName ?? "comprobante",
    };
  } catch {
    return { ok: false, error: "No se pudo leer el comprobante." };
  }
}

/**
 * Revisa el comprobante pendiente de una reserva: verificarlo o rechazarlo.
 *
 * `APROBADO` quiere decir **«alguien de MotoMas miró la imagen y la dio por
 * buena»**. No es un ingreso registrado: el dinero sigue naciendo en Caja
 * cuando la venta se factura. Quién lo revisó y cuándo queda en la fila.
 *
 * Patch CRM-INT1 — lo que hace depende de dónde vino el comprobante:
 *
 * - **Subido por un empleado** (la reserva ya está ACTIVA): aprobarlo sólo lo
 *   marca verificado; rechazarlo **libera la unidad** y devuelve la reserva a
 *   PENDIENTE_PAGO, como hasta ahora — la moto estaba apartada por una prueba
 *   que resultó no serlo.
 * - **Subido por el cliente desde el portal** (la reserva sigue
 *   PENDIENTE_PAGO): aprobarlo **es lo que aparta la unidad**; rechazarlo no
 *   tiene nada que liberar.
 *
 * Rechazar exige un motivo: el cliente lo recibe en su portal, y «rechazado»
 * sin explicación no le dice qué volver a enviar.
 */
export async function reviewReservationPaymentProof(input: {
  reservationId: string;
  aprobar: boolean;
  notas?: string | null;
}): Promise<OperationActionResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canReviewReservationPaymentProofs(session.roleEnum)) {
    return { ok: false, error: "No tienes permiso para revisar comprobantes." };
  }

  const reviewNotes = input.notas?.trim()?.slice(0, 500) || null;
  if (!input.aprobar && (!reviewNotes || reviewNotes.length < 5)) {
    return {
      ok: false,
      error:
        "Indica el motivo del rechazo: el cliente lo verá para saber qué volver a enviar.",
    };
  }

  const actorBranch = sessionBranchCode(session.branchId);

  try {
    const prisma = getPrisma();
    const reservation = await prisma.reservation.findUnique({
      where: { id: input.reservationId },
      include: {
        branch: true,
        motorcycleUnit: { select: { name: true } },
        sale: { select: { id: true } },
        paymentProofs: {
          where: { status: "PENDIENTE_REVISION" },
          take: 1,
        },
      },
    });
    const proof = reservation?.paymentProofs[0];
    if (!reservation || !proof) {
      return {
        ok: false,
        error: "Esta reserva no tiene un comprobante pendiente de revisión.",
      };
    }
    if (
      !canAccessBranch(session.roleEnum, actorBranch, reservation.branch.code)
    ) {
      return { ok: false, error: "Esta reserva no está dentro de tu alcance." };
    }
    if (
      reservation.status !== "PENDIENTE_PAGO" &&
      reservation.status !== "ACTIVA"
    ) {
      return {
        ok: false,
        error: "La reserva ya no está en curso; su comprobante no se revisa.",
      };
    }
    if (!input.aprobar && reservation.sale) {
      return {
        ok: false,
        error: "No puedes rechazar el comprobante de una reserva ya vendida.",
      };
    }

    const activatesNow =
      input.aprobar && reservation.status === "PENDIENTE_PAGO";
    const releasesUnit = !input.aprobar && reservation.status === "ACTIVA";

    await prisma.$transaction(async (tx) => {
      // `status` en el `where`: si otra persona lo revisó a la vez, esta
      // revisión no pisa aquella.
      const reviewed = await tx.reservationPaymentProof.updateMany({
        where: { id: proof.id, status: "PENDIENTE_REVISION" },
        data: {
          status: input.aprobar ? "APROBADO" : "RECHAZADO",
          reviewedById: session.uid,
          reviewedAt: new Date(),
          reviewNotes,
        },
      });
      if (reviewed.count === 0) throw new Error("ALREADY_REVIEWED");

      if (activatesNow) {
        await reserveUnitInTransaction(
          tx,
          reservation,
          session.uid,
          `Reserva ${reservation.reservationNumber}: comprobante del cliente verificado`,
          proof.reference,
        );
      }

      if (releasesUnit) {
        await tx.reservation.update({
          where: { id: reservation.id },
          data: {
            status: "PENDIENTE_PAGO",
            confirmedAt: null,
            activeUnitLock: reservation.motorcycleUnitId,
          },
        });
        await tx.motorcycleUnit.updateMany({
          where: { id: reservation.motorcycleUnitId, status: "RESERVED" },
          data: { status: "AVAILABLE" },
        });
      }

      // Quien subió el comprobante tiene que saber el resultado; si lo subió el
      // cliente, el aviso de abajo es el suyo. El vendedor de la reserva se
      // entera también cuando el comprobante vino del portal: es su cliente.
      await notifyUsers(tx, {
        userIds: proof.uploadedById
          ? [proof.uploadedById]
          : [reservation.sellerId],
        exceptUserId: session.uid,
        kind: "COMPROBANTE_REVISADO",
        title: input.aprobar
          ? "Se verificó el comprobante de una reserva"
          : "Se rechazó el comprobante de una reserva",
        body: input.aprobar
          ? `Reserva ${reservation.reservationNumber} verificada.`
          : `Reserva ${reservation.reservationNumber}: ${reviewNotes}`,
        reservationId: reservation.id,
      });
      await notify(tx, {
        customerId: reservation.customerId,
        reservationId: reservation.id,
        kind: input.aprobar ? "COMPROBANTE_APROBADO" : "COMPROBANTE_RECHAZADO",
        title: input.aprobar
          ? "Verificamos tu comprobante"
          : "No pudimos validar tu comprobante",
        body: input.aprobar
          ? (reviewNotes ??
            `El comprobante de la reserva ${reservation.reservationNumber} quedó verificado.`)
          : `${reviewNotes} Puedes enviar un comprobante nuevo desde «Mi reserva».`,
      });
    });

    revalidatePath("/panel/reservas");
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === UNIT_UNAVAILABLE) {
      return { ok: false, error: UNIT_UNAVAILABLE_MESSAGE };
    }
    if (error instanceof Error && error.message === "ALREADY_REVIEWED") {
      return { ok: false, error: "El comprobante ya fue revisado." };
    }
    return { ok: false, error: "No se pudo revisar el comprobante." };
  }
}

export async function cancelReservation(input: {
  reservationId: string;
  notes?: string | null;
}): Promise<OperationActionResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canManageReservations(session.roleEnum)) {
    return { ok: false, error: NO_PERMISSION };
  }

  const actorBranch = sessionBranchCode(session.branchId);

  try {
    const prisma = getPrisma();
    const reservation = await prisma.reservation.findUnique({
      where: { id: input.reservationId },
      include: {
        branch: true,
        motorcycleUnit: true,
        sale: { select: { id: true } },
      },
    });
    if (!reservation) return { ok: false, error: "La reserva no existe." };

    if (
      !scopeAllows(session.roleEnum, actorBranch, session.uid, {
        branchCode: reservation.branch.code,
        sellerId: reservation.sellerId,
      })
    ) {
      return { ok: false, error: "Esta reserva no está dentro de tu alcance." };
    }
    if (
      reservation.status !== "ACTIVA" &&
      reservation.status !== "PENDIENTE_PAGO"
    ) {
      return { ok: false, error: "Esta reserva ya no está en curso." };
    }
    if (reservation.sale) {
      return {
        ok: false,
        error: "No puedes cancelar una reserva que ya tiene una venta.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.reservation.update({
        where: { id: reservation.id },
        data: {
          status: "CANCELADA",
          cancelledAt: new Date(),
          // Suelta el candado: la unidad vuelve a admitir una reserva nueva.
          // Es NULL y no el id porque PostgreSQL trata los NULL como distintos
          // entre sí, que es lo que deja convivir todo el histórico cancelado.
          activeUnitLock: null,
          notes: input.notes?.trim() || reservation.notes,
        },
      });
      // Only free the unit if it is still held by this reservation.
      if (reservation.motorcycleUnit.status === "RESERVED") {
        await tx.motorcycleUnit.update({
          where: { id: reservation.motorcycleUnitId },
          data: { status: "AVAILABLE" },
        });
      }
    });

    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo cancelar la reserva." };
  }
}

export async function completeReservation(input: {
  reservationId: string;
}): Promise<OperationActionResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canManageReservations(session.roleEnum)) {
    return { ok: false, error: NO_PERMISSION };
  }

  const actorBranch = sessionBranchCode(session.branchId);

  try {
    const prisma = getPrisma();
    const reservation = await prisma.reservation.findUnique({
      where: { id: input.reservationId },
      include: { branch: true },
    });
    if (!reservation) return { ok: false, error: "La reserva no existe." };
    if (
      !scopeAllows(session.roleEnum, actorBranch, session.uid, {
        branchCode: reservation.branch.code,
        sellerId: reservation.sellerId,
      })
    ) {
      return { ok: false, error: "Esta reserva no está dentro de tu alcance." };
    }
    if (reservation.status !== "ACTIVA") {
      return { ok: false, error: "Solo puedes completar una reserva activa." };
    }

    await prisma.reservation.update({
      where: { id: reservation.id },
      data: {
        status: "COMPLETADA",
        completedAt: new Date(),
        activeUnitLock: null,
      },
    });
    revalidatePath("/panel/reservas");
    return { ok: true };
  } catch {
    return { ok: false, error: "No se pudo completar la reserva." };
  }
}

// --- Sales ---------------------------------------------------------------

export type CreateSaleResult =
  | { ok: true; saleId: string; saleNumber: string }
  | { ok: false; error: string };

export async function createSale(input: {
  customerId: string;
  motorcycleUnitId: string;
  type: string;
  customerFileId?: string | null;
  reservationId?: string | null;
  notes?: string | null;
  financialTerms?: SaleFinancialInput;
}): Promise<CreateSaleResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  // **Reportar la venta es del Líder de ventas, no del Vendedor.**
  //
  // `canManageSales` (que un Vendedor sí pasa) abre el módulo y deja ver y
  // entregar; `canRegisterSales` es el acto de cierre. La comprobación está aquí
  // y no en el botón: un Vendedor que llame a esta acción a mano recibe el mismo
  // rechazo que si no hubiera pantalla.
  if (!canRegisterSales(session.roleEnum)) {
    return {
      ok: false,
      error:
        "Solo un Líder de ventas o superior puede reportar una venta. " +
        "Pídele a tu líder que la registre.",
    };
  }
  if (!input.customerId) return { ok: false, error: "Selecciona un cliente." };
  if (!input.motorcycleUnitId)
    return { ok: false, error: "Selecciona una unidad." };
  if (!isSaleTypeValue(input.type)) {
    return { ok: false, error: "Tipo de venta no válido." };
  }
  const mode = autoPostingMode();
  const financialTerms = input.financialTerms;
  if (mode !== "off" && !financialTerms) {
    return { ok: false, error: "Confirma las condiciones financieras para reportar la venta." };
  }

  const actorBranch = sessionBranchCode(session.branchId);
  const fileId = input.customerFileId?.trim() || null;
  const reservationId = input.reservationId?.trim() || null;

  try {
    const prisma = getPrisma();

    const unit = await prisma.motorcycleUnit.findUnique({
      where: { id: input.motorcycleUnitId },
      include: { branch: true },
    });
    if (!unit) return { ok: false, error: "La unidad no existe." };
    if (!canAccessBranch(session.roleEnum, actorBranch, unit.branch.code)) {
      return { ok: false, error: "La unidad no pertenece a tu sucursal." };
    }
    if (unit.status !== "AVAILABLE" && unit.status !== "RESERVED") {
      return {
        ok: false,
        error: "Solo puedes vender una unidad disponible o reservada.",
      };
    }

    const existingSale = await prisma.sale.findUnique({
      where: { motorcycleUnitId: unit.id },
      select: { id: true },
    });
    if (existingSale) {
      return { ok: false, error: "La unidad ya tiene una venta registrada." };
    }

    const customer = await prisma.customer.findUnique({
      where: { id: input.customerId },
    });
    if (!customer) return { ok: false, error: "El cliente no existe." };

    if (fileId) {
      const file = await prisma.customerFile.findUnique({
        where: { id: fileId },
      });
      if (!file || file.customerId !== input.customerId) {
        return { ok: false, error: "El expediente no corresponde al cliente." };
      }
    }

    if (
      session.roleEnum === "VENDEDOR" &&
      !(await sellerOwnsCustomer(session.uid, input.customerId, fileId))
    ) {
      return {
        ok: false,
        error: "Solo puedes vender a tus clientes o expedientes.",
      };
    }

    // Resolve/validate reservation linkage.
    let linkedReservationId: string | null = null;
    // Patch CRM-QA1. «Viva» incluye PENDIENTE_PAGO: una solicitud de reserva sin
    // pagar no bloquea la unidad, pero sí impide venderla por debajo a otra
    // persona sin que nadie se entere de que había un cliente esperando.
    const activeReservation = await prisma.reservation.findFirst({
      where: {
        motorcycleUnitId: unit.id,
        status: { in: ["PENDIENTE_PAGO", "ACTIVA"] },
      },
    });

    if (reservationId) {
      const reservation = await prisma.reservation.findUnique({
        where: { id: reservationId },
      });
      if (!reservation) return { ok: false, error: "La reserva no existe." };
      if (
        reservation.motorcycleUnitId !== unit.id ||
        reservation.customerId !== input.customerId
      ) {
        return {
          ok: false,
          error: "La reserva no corresponde al cliente y la unidad.",
        };
      }
      if (reservation.status === "PENDIENTE_PAGO") {
        return {
          ok: false,
          error:
            "La reserva sigue pendiente de pago. Registra el comprobante antes de vender.",
        };
      }
      if (reservation.status !== "ACTIVA") {
        return { ok: false, error: "La reserva ya no está activa." };
      }
      linkedReservationId = reservation.id;
    } else if (unit.status === "RESERVED") {
      // A reserved unit can only be sold through its active reservation.
      return {
        ok: false,
        error:
          "La unidad está reservada: la venta debe hacerse desde su reserva activa.",
      };
    }

    if (activeReservation && activeReservation.id !== linkedReservationId) {
      return {
        ok: false,
        error:
          "La unidad tiene una reserva en curso distinta; véndela desde esa reserva.",
      };
    }

    const saleNumber = generateCode("VEN");
    const created = await prisma.$transaction(async (tx) => {
      if (!(await commercialUnitFree(tx, unit))) return null;
      const sale = await tx.sale.create({
        data: {
          saleNumber,
          customerId: input.customerId,
          customerFileId: fileId,
          reservationId: linkedReservationId,
          motorcycleUnitId: unit.id,
          branchId: unit.branchId,
          sellerId: session.uid,
          type: input.type as SaleTypeInput,
          status: "COMPLETADA",
          notes: input.notes?.trim() || null,
        },
      });
      await tx.motorcycleUnit.update({
        where: { id: unit.id },
        data: { status: "SOLD" },
      });
      await addMovement(tx, {
        unitId: unit.id,
        branchId: unit.branchId,
        type: "VENTA",
        reason: `Venta ${saleNumber}`,
        notes: input.notes?.trim() || null,
        userId: session.uid,
      });
      if (linkedReservationId) {
        await tx.reservation.update({
          where: { id: linkedReservationId },
          // Suelta el candado de la unidad: la reserva cumplió su función y la
          // moto ya no está «en curso», está vendida.
          data: {
            status: "COMPLETADA",
            completedAt: new Date(),
            activeUnitLock: null,
          },
        });
      }
      if (mode !== "off" && financialTerms) {
        await confirmSaleTerms(tx, sale, financialTerms);
        await processMotorcycleSaleFinance(tx, { userId: session.uid, role: session.roleEnum }, mode, sale.id, "CAPTURE");
      }
      return sale;
    });
    if (!created)
      return {
        ok: false,
        error: "La moto cambió de estado o tiene un traslado autorizado.",
      };

    revalidatePath("/panel/ventas");
    revalidatePath("/panel/reservas");
    return { ok: true, saleId: created.id, saleNumber };
  } catch (error) {
    return { ok: false, error: isFinancialRuleError(error) ? error.message : "No se pudo registrar la venta." };
  }
}

export async function markSaleDelivered(input: {
  saleId: string;
}): Promise<OperationActionResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };

  const session = await getCurrentUserSession();
  if (!session) return { ok: false, error: NO_SESSION };
  if (!canManageSales(session.roleEnum)) {
    return { ok: false, error: NO_PERMISSION };
  }

  const actorBranch = sessionBranchCode(session.branchId);

  try {
    const prisma = getPrisma();
    const sale = await prisma.sale.findUnique({
      where: { id: input.saleId },
      include: { branch: true },
    });
    if (!sale) return { ok: false, error: "La venta no existe." };
    if (
      !scopeAllows(session.roleEnum, actorBranch, session.uid, {
        branchCode: sale.branch.code,
        sellerId: sale.sellerId,
      })
    ) {
      return { ok: false, error: "Esta venta no está dentro de tu alcance." };
    }
    if (sale.status !== "COMPLETADA") {
      return {
        ok: false,
        error: "Solo puedes entregar una venta completada.",
      };
    }

    const mode = autoPostingMode();
    const delivered = await prisma.$transaction(async (tx) => {
      const moved = await deliverSaleInTransaction(tx, sale, session.uid);
      if (moved) {
        const configured = mode !== "off" || Boolean(await tx.motorcycleSaleFinance.findUnique({
          where: { saleId: sale.id }, select: { saleId: true },
        }));
        if (configured) {
          await processMotorcycleSaleFinance(tx, { userId: session.uid, role: session.roleEnum },
            mode === "off" ? "deferred" : mode, sale.id, "RECOGNITION");
        }
      }
      return moved;
    });
    return delivered ? { ok: true } : { ok: false, error: "Solo puedes entregar una venta completada." };
  } catch (error) {
    return { ok: false, error: isFinancialRuleError(error) ? error.message : "No se pudo marcar la venta como entregada." };
  }
}

// --- Transfers -----------------------------------------------------------

export type CreateTransferResult =
  | { ok: true; transferId: string; transferNumber: string }
  | { ok: false; error: string };

export async function createTransfer(input: {
  motorcycleUnitId: string;
  destinationBranchCode: string;
  originBranchCode?: string;
  reason: string;
}): Promise<CreateTransferResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };
  const s = await getCurrentUserSession();
  if (!s || !canManageTransfers(s.roleEnum))
    return { ok: false, error: NO_PERMISSION };
  const reason = input.reason?.trim();
  if (
    !input.motorcycleUnitId ||
    !input.destinationBranchCode ||
    !reason ||
    reason.length > 500
  )
    return {
      ok: false,
      error:
        "Seleccioná la moto, el destino y un motivo de hasta 500 caracteres.",
    };
  try {
    return await getPrisma().$transaction(
      async (tx): Promise<CreateTransferResult> => {
        await lockUnit(tx, input.motorcycleUnitId);
        const unit = await tx.motorcycleUnit.findFirst({
          where: {
            id: input.motorcycleUnitId,
            ...transferable,
            transferOrders: { none: liveTransfer },
          },
          include: { branch: true },
        });
        const dest = await tx.branch.findFirst({
          where: { code: input.destinationBranchCode, isActive: true },
        });
        if (
          !unit ||
          !dest ||
          dest.id === unit.branchId ||
          (input.originBranchCode &&
            input.originBranchCode !== unit.branch.code)
        )
          return {
            ok: false,
            error:
              "Revisá las sucursales y la disponibilidad. La moto puede tener una reserva u otro traslado.",
          };
        if (
          s.roleEnum !== "ADMIN" &&
          s.branchId !== unit.branch.code &&
          (s.branchId !== dest.code || !canApproveTransfers(s.roleEnum))
        )
          return { ok: false, error: NO_PERMISSION };
        const transferNumber = generateCode("TRA");
        const order = await tx.transferOrder.create({
          data: {
            transferNumber,
            motorcycleUnitId: unit.id,
            originBranchId: unit.branchId,
            destinationBranchId: dest.id,
            reason,
            requestedById: s.uid,
          },
        });
        return { ok: true, transferNumber, transferId: order.id };
      },
    );
  } catch {
    return {
      ok: false,
      error: "No se pudo registrar la solicitud. Actualizá la bandeja.",
    };
  }
}

type TransferInput = { transferId: string; notes?: string };
async function changeTransfer(
  input: TransferInput,
  action: "approve" | "dispatch" | "receive" | "cancel",
): Promise<OperationActionResult> {
  if (!isDatabaseConfigured()) return { ok: false, error: DB_REQUIRED };
  const s = await getCurrentUserSession();
  if (!s || !canApproveTransfers(s.roleEnum) || !input.transferId)
    return { ok: false, error: NO_PERMISSION };
  const stale = {
    ok: false as const,
    error:
      "La orden o la moto cambió. Actualizá la bandeja y revisá el estado.",
  };
  try {
    return await getPrisma().$transaction(
      async (tx): Promise<OperationActionResult> => {
        const ref = await tx.transferOrder.findUnique({
          where: { id: input.transferId },
          select: { motorcycleUnitId: true },
        });
        if (!ref) return stale;
        const id = ref.motorcycleUnitId;
        await lockUnit(tx, id);
        const t = await tx.transferOrder.findUnique({
          where: { id: input.transferId },
          include: {
            originBranch: true,
            destinationBranch: true,
            motorcycleUnit: true,
          },
        });
        if (
          !t ||
          t.motorcycleUnitId !== id ||
          t.originBranchId === t.destinationBranchId
        )
          return stale;
        const origin =
          s.roleEnum === "ADMIN" || s.branchId === t.originBranch.code;
        const dest =
          s.roleEnum === "ADMIN" || s.branchId === t.destinationBranch.code;
        if (
          !(action === "receive"
            ? dest
            : action === "cancel"
              ? origin || dest
              : origin)
        )
          return { ok: false, error: NO_PERMISSION };
        const where = { id: t.id, status: t.status };
        const now = new Date();
        if (action === "cancel") {
          if (t.status !== "PENDIENTE" && t.status !== "APROBADO") return stale;
          const notes = input.notes?.trim();
          if (!notes || notes.length > 500)
            return {
              ok: false,
              error: "Indicá por qué se rechaza o cancela la orden.",
            };
          await tx.transferOrder.update({
            where,
            data: {
              status: "CANCELADO",
              cancelledById: s.uid,
              cancelledAt: now,
              notes,
            },
          });
          return { ok: true };
        }
        if (
          !t.originBranch.isActive ||
          !t.destinationBranch.isActive ||
          t.motorcycleUnit.branchId !== t.originBranchId ||
          t.motorcycleUnit.exitDate
        )
          return stale;
        if (action === "receive") {
          if (
            t.status !== "EN_TRANSITO" ||
            t.motorcycleUnit.status !== "IN_TRANSFER"
          )
            return stale;
          await tx.transferOrder.update({
            where,
            data: { status: "RECIBIDO", receivedById: s.uid, receivedAt: now },
          });
          await tx.motorcycleUnit.update({
            where: { id },
            data: { status: "AVAILABLE", branchId: t.destinationBranchId },
          });
        } else {
          if (t.status !== (action === "approve" ? "PENDIENTE" : "APROBADO"))
            return stale;
          const free = await tx.motorcycleUnit.findFirst({
            where: {
              id,
              ...transferable,
              transferOrders: {
                none: {
                  id: { not: t.id },
                  status: { in: ["APROBADO", "EN_TRANSITO"] },
                },
              },
            },
            select: { id: true },
          });
          if (!free)
            return {
              ok: false,
              error:
                "Unidad no disponible. Revisá reservas, ventas y traslados abiertos.",
            };
          if (action === "approve") {
            await tx.transferOrder.update({
              where,
              data: {
                status: "APROBADO",
                approvedById: s.uid,
                approvedAt: now,
              },
            });
            return { ok: true };
          }
          await tx.transferOrder.update({
            where,
            data: {
              status: "EN_TRANSITO",
              dispatchedById: s.uid,
              dispatchedAt: now,
            },
          });
          await tx.motorcycleUnit.update({
            where: { id },
            data: { status: "IN_TRANSFER" },
          });
        }
        const entering = action === "receive";
        await addMovement(tx, {
          unitId: id,
          branchId: entering ? t.destinationBranchId : t.originBranchId,
          type: entering ? "TRASLADO_ENTRADA" : "TRASLADO_SALIDA",
          reason: "Traslado " + t.transferNumber,
          notes: t.reason,
          userId: s.uid,
        });
        return { ok: true };
      },
    );
  } catch {
    return stale;
  }
}
export async function approveTransfer(input: TransferInput) {
  return changeTransfer(input, "approve");
}
export async function dispatchTransfer(input: TransferInput) {
  return changeTransfer(input, "dispatch");
}
export async function receiveTransfer(input: TransferInput) {
  return changeTransfer(input, "receive");
}
export async function cancelTransfer(input: TransferInput) {
  return changeTransfer(input, "cancel");
}
// --- Scope helper --------------------------------------------------------

/**
 * ¿Puede este actor operar sobre esta reserva o esta venta?
 *
 * Patch CRM-AUD1 — **se resuelve el alcance, no se ramifica por rol.**
 *
 * Esta función preguntaba `if (role === "GERENTE")` y mandaba todo lo demás a
 * «sólo sus propios registros». Cuando CRM-QA1 dio alcance de sucursal al
 * `LIDER_VENTAS`, quedó una contradicción visible para el usuario: el líder
 * **veía** las reservas de todo su equipo en la lista —`listReservations` usa
 * `getOperationsScopeForUser`, que sí le da la sucursal— y al pulsar «Cancelar»
 * sobre la de un vendedor suyo recibía «Esta reserva no está dentro de tu
 * alcance». Una pantalla que ofrece una acción que siempre falla.
 *
 * Ahora deriva del mismo `getOperationsScopeForUser` que alimenta la lista, así
 * que lo que se ve y lo que se puede hacer no pueden volver a divergir.
 */
function scopeAllows(
  role: Parameters<typeof canAccessBranch>[0],
  actorBranch: string | null,
  userId: string,
  record: { branchCode: string; sellerId: string },
): boolean {
  const scope = getOperationsScopeForUser(role, actorBranch, userId);
  if (scope.level === "global") return true;
  if (scope.level === "branch") return record.branchCode === scope.branchCode;
  return (
    record.branchCode === scope.branchCode && record.sellerId === scope.userId
  );
}

type SaleTypeInput = "CONTADO" | "FINANCIAMIENTO_EXTERNO";

export async function findTransferUnits(origin: string, term: string) {
  const s = await getCurrentUserSession();
  if (
    !s ||
    !canManageTransfers(s.roleEnum) ||
    !isDatabaseConfigured() ||
    !origin
  )
    return [];
  const db = getPrisma();
  if (s.roleEnum !== "ADMIN") {
    if (!canApproveTransfers(s.roleEnum) && s.branchId !== origin) return [];
    if (
      !(await db.branch.findFirst({
        where: { code: s.branchId, isActive: true },
      }))
    )
      return [];
  }
  const q = term.trim().slice(0, 100);
  return db.motorcycleUnit.findMany({
    where: {
      ...transferable,
      branch: { code: origin, isActive: true },
      transferOrders: { none: liveTransfer },
      OR: q
        ? ["name", "chassisNumber", "model", "brand", "color"].map((key) => ({
            [key]: { contains: q, mode: "insensitive" },
          }))
        : undefined,
    },
    select: {
      id: true,
      name: true,
      chassisNumber: true,
      color: true,
      year: true,
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 51,
  });
}
