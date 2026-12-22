import { desiredBranches } from "@/shared/operations-branches";
import { userRoleEnums, type UserRoleEnum } from "@/server/auth/roles";
import type { SessionPayload } from "@/server/auth/session";

/**
 * Pure authorization predicates shared by server (enforcement) and client
 * (UI gating). These never read cookies or the database — pass the role/branch
 * already resolved from the session.
 *
 * Marketing reads commercial data through its dedicated read-only routes.
 * Patch 4.0D activates SOPORTE_TECNICO only for the dedicated support
 * predicates and scope. Both roles remain excluded from every unrelated
 * financial and user-management allow-lists. Call Center operates CRM and
 * reservations globally. Sales Leads, Managers and Admin manage inventory.
 *
 * Patch CRM-QA1 activates LIDER_VENTAS. **No es un rol nuevo de cero: es
 * VENDEDOR mas supervision.** La regla para leer este archivo es que, salvo los
 * predicados de supervision listados abajo, alli donde aparece `VENDEDOR`
 * aparece tambien `LIDER_VENTAS`. Lo que el lider anade sobre un vendedor:
 *
 * - {@link canAssignLeads} y {@link canAssignCustomers} - reparte el trabajo.
 * - {@link canRegisterSales} - **reporta la venta; el vendedor ya no.**
 * - {@link canReviewExpedienteDocuments} y
 *   {@link canReviewReservationPaymentProofs} - revisa lo que su equipo sube.
 * - {@link getCrmScopeForUser} le da alcance de sucursal, no personal.
 *
 * Lo que NO anade, por no ser suyo: Caja, Contabilidad, Soporte, gestion de
 * usuarios y configuracion del sistema. El control de inventario se habilita
 * explícitamente para el Líder en CRM-CC1. De
 * Marketing (Patch CRM-INT1) solo ve las campanas de su sucursal y confirma
 * cuantos leads recibio de cada una ({@link canConfirmCampaignLeads}); no crea
 * ni edita campanas y no ve presupuesto ni gasto.
 */

/**
 * Patch CRM-QA1. Los dos roles que venden en el piso. Existe para que "vendedor
 * o lider" se escriba una sola vez: cada predicado comercial que los incluya a
 * los dos lo llama, en lugar de repetir la disyuncion y arriesgarse a que una
 * futura ampliacion toque unos sitios y no otros.
 */
function isSalesFloorRole(role: UserRoleEnum): boolean {
  return role === "VENDEDOR" || role === "LIDER_VENTAS";
}

export function canViewCosts(role: UserRoleEnum): boolean {
  // Accountant and Admin see global costs; Manager sees own-branch costs.
  // Seller, Sales Lead and Cashier never see costs - supervising a team is not
  // a reason to see what the company paid for a unit.
  return role === "ADMIN" || role === "CONTADOR" || role === "GERENTE";
}

export function canManageInventory(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE";
}

/** Motorcycle control does not grant purchasing or spare-parts permissions. */
export function canManageMotorcycleInventory(role: UserRoleEnum): boolean {
  return canManageInventory(role) || role === "LIDER_VENTAS" || role === "INVENTARIANTE";
}

export function canRegisterMotorcycleIngress(role: UserRoleEnum): boolean {
  return canManageMotorcycleInventory(role);
}

export function canRegisterMotorcycleEgress(role: UserRoleEnum): boolean {
  return canManageMotorcycleInventory(role);
}

export function isGlobalScopeRole(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "CONTADOR";
}

/** Unit availability has no costs; reading it does not authorize movements. */
export function canViewInventory(role: UserRoleEnum): boolean {
  return canManageMotorcycleInventory(role) || canOperateCrm(role);
}

export type BranchScope =
  | { global: true; branchCode: null }
  | { global: false; branchCode: string };

export function getBranchScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
): BranchScope {
  if (isGlobalScopeRole(role)) {
    return { global: true, branchCode: null };
  }
  // Missing branch context must fail closed for every non-global role. The
  // empty code cannot resolve to a real branch and never widens to global.
  return { global: false, branchCode: branchCode ?? "" };
}

export function canAccessBranch(
  role: UserRoleEnum,
  userBranchCode: string | null,
  targetBranchCode: string,
): boolean {
  const scope = getBranchScopeForUser(role, userBranchCode);
  if (scope.global) return true;
  return scope.branchCode === targetBranchCode;
}

/**
 * CRM (Customers / Leads / Expedientes) access. Only Admin, Manager and Seller
 * operate the commercial CRM. Cashier and Accountant never do.
 */
export function canOperateCrm(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "CALL_CENTER" || isSalesFloorRole(role);
}

/**
 * Reparto de leads. Patch CRM-QA1 anade al Lider de ventas: hasta ahora solo
 * Admin y Gerente podian asignar, y en una sucursal donde el gerente no esta
 * todo el dia eso dejaba a los vendedores con la bandeja vacia y sin forma de
 * recibir trabajo. Ese era el sintoma que la QA reporto como "el vendedor no
 * puede entrar a Leads".
 */
export function canAssignLeads(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Reparto de cartera: a que vendedor pertenece un cliente. Mismo nivel que
 * asignar leads y por la misma razon - decidir quien atiende a quien es
 * supervision, no venta.
 */
export function canAssignCustomers(role: UserRoleEnum): boolean {
  return role==="CALL_CENTER" || canAssignLeads(role);
}

/**
 * Three-level CRM visibility scope resolved from the session:
 * - `global`   → Admin sees all branches.
 * - `branch`   → Manager sees only their branch.
 * - `personal` → Seller sees their portfolio. Call Center sees records they created in the selected branch.
 *
 * `branchCode` is a branch code (slug), never the internal "all" sentinel.
 */
export type CrmScope =
  | { level: "global" }
  | { level: "branch"; branchCode: string }
  | { level: "personal"; userId: string; branchCode: string | null; createdOnly?: true };

export function getCrmScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
  userId: string,
): CrmScope {
  if (role === "ADMIN") return { level: "global" };
  if (role === "CALL_CENTER") return { level: "personal", userId, branchCode, createdOnly: true };
  // Patch CRM—QA1. El Lider de ventas supervisa a su equipo, y no se puede
  // supervisar lo que no se ve: su alcance es la sucursal, igual que el del
  // Gerente. Sin branchCode cae a personal, que es fallar cerrado.
  if ((role === "GERENTE" || role === "LIDER_VENTAS") && branchCode) {
    return { level: "branch", branchCode };
  }
  // Seller — and any fallback — see only their own assigned/personal data.
  return { level: "personal", userId, branchCode };
}

/**
 * Operations (Reservations / Sales / Transfers, Patch 3.2B). Only Admin,
 * Manager and Seller operate here. Cashier and Accountant never do.
 */
export function canManageReservations(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "CALL_CENTER" || isSalesFloorRole(role);
}

/**
 * Entrar al modulo de Ventas y operar sobre las ventas ya registradas (leerlas,
 * marcar la entrega). **No autoriza registrar una venta**: eso es
 * {@link canRegisterSales}.
 *
 * Los dos predicados existen separados porque la regla del negocio separa
 * exactamente ahi: un vendedor sigue siendo el responsable comercial de la venta
 * y tiene que verla, pero el acto de reportarla es del Lider de ventas.
 */
export function canManageSales(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || isSalesFloorRole(role);
}

/**
 * Patch CRM-QA1 - **registrar la venta.** El acto que cierra la operacion,
 * marca la unidad como vendida y consume la reserva.
 *
 * Un VENDEDOR queda fuera **a proposito**: puede trabajar el lead, el
 * expediente, la reserva y seguir figurando como vendedor responsable de la
 * venta, pero no ejecuta el cierre. Quien lo ejecuta es el Lider de ventas.
 *
 * Esto vive aqui, en un predicado del servidor que `createSale` consulta, y no
 * en un boton oculto: una peticion directa de un vendedor se rechaza igual.
 */
export function canRegisterSales(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/** Requesting/creating a transfer (a Seller may request). */
export function canManageTransfers(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || isSalesFloorRole(role);
}

/** Approving, dispatching, receiving or cancelling a transfer (origin/destination validated in actions). */
export function canApproveTransfers(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Operations visibility scope. Identical shape/semantics to {@link CrmScope}:
 * global (Admin) / branch (Manager) / personal (Seller sees own records).
 */
export function getOperationsScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
  userId: string,
): CrmScope {
  return getCrmScopeForUser(role, branchCode, userId);
}

/**
 * Expediente support (proforma / document checklist / manual credit follow-up,
 * Patch 3.3B). This lives inside the commercial expediente, so it follows CRM
 * access exactly: Admin, Manager and Seller operate it; Cashier and Accountant
 * are blocked outright (the Accountant reviews accounting documents in
 * Contabilidad, not commercial expedientes — no read-only exception exists).
 */
export function canOperateExpedientes(role: UserRoleEnum): boolean {
  return canOperateCrm(role);
}

/** Revisar (aprobar/rechazar) documentos del checklist es supervision. */
export function canReviewExpedienteDocuments(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Patch CRM-QA1 - revisar el comprobante de pago que alguien subio para retener
 * una unidad. Aprobarlo o rechazarlo cambia si la moto sigue bloqueada, asi que
 * es supervision.
 */
export function canReviewReservationPaymentProofs(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Patch CRM-QA1 - pedirle dinero a un cliente desde la web. El importe lo fija
 * quien pasa este predicado y el servidor lo conserva; el cliente solo paga lo
 * que ya esta escrito.
 */
export function canManagePaymentRequests(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Patch CRM-QA1 - dar de alta y mantener proveedores.
 *
 * **Reutiliza `ThirdParty` con `type = PROVEEDOR`**, que es el agregado de
 * proveedor que este repositorio ya tiene desde POS1.2-A. Lo que faltaba no era
 * el modelo: era que quien crea ordenes de compra (Gerente, via
 * {@link canManageInventory}) pudiera verlos y registrarlos sin entrar en
 * Contabilidad, donde su unico CRUD estaba encerrado tras
 * {@link canOperateContabilidad}. Ese encierro es lo que la QA vio como "los
 * proveedores no aparecen".
 */
export function canManageSuppliers(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "CONTADOR";
}

/**
 * Expediente-support visibility scope. Same shape/semantics as {@link CrmScope}:
 * global (Admin) / branch (Manager) / personal (Seller sees own expedientes).
 */
export function getExpedienteScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
  userId: string,
): CrmScope {
  return getCrmScopeForUser(role, branchCode, userId);
}

/**
 * Commercial activities / follow-ups (Patch 3.3C.1). An activity always hangs
 * off the commercial flow (a lead, a customer or an expediente), so it follows
 * CRM access exactly: Admin, Manager and Seller operate it; Cashier and
 * Accountant are blocked outright, with no read-only exception.
 */
export function canOperateActivities(role: UserRoleEnum): boolean {
  return canOperateCrm(role);
}

export function canAssignActivities(role: UserRoleEnum): boolean {
  return canAssignLeads(role) || role === "CALL_CENTER";
}

/**
 * Patch CRM-QA1 - el Vendedor **si** registra actividades. Siempre pudo:
 * `canOperateActivities` lo permite desde 3.3C.1. Lo que la QA vio como "solo el
 * supervisor registra actividades" era que el unico punto de entrada real era el
 * detalle de un expediente, y un vendedor sin expedientes no tenia ninguno. El
 * arreglo no fue un permiso: fue poder colgar la actividad de un lead.
 */

/**
 * Activity visibility scope. Same shape/semantics as {@link CrmScope}: global
 * (Admin) / branch (Manager) / personal (Seller sees only activities assigned to
 * them or hanging off an expediente/lead they own).
 */
export function getActivityScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
  userId: string,
): CrmScope {
  return getCrmScopeForUser(role, branchCode, userId);
}

/**
 * Caja access (Patch 3.4B). Admin supervises globally, Manager supervises their
 * branch and Cashier operates their own branch/sessions. Seller and Accountant
 * do not enter the operational Caja layer; accounting review remains isolated
 * in Contabilidad until that module is migrated explicitly.
 */
export function canAccessCaja(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "CAJERO";
}

/** Cashier operates Caja; Admin retains explicit operational fallback. */
export function canOperateCaja(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "CAJERO";
}

/** Caja closing review is supervision, never a Cashier action. */
export function canReviewCaja(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE";
}

export type CajaScope =
  | { level: "global" }
  | { level: "branch"; branchCode: string }
  | { level: "cashier"; branchCode: string; userId: string }
  | { level: "none" };

/**
 * Safe Caja scope. Missing branch context and blocked roles resolve to `none`
 * rather than accidentally widening to global access.
 */
export function getCajaScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
  userId: string,
): CajaScope {
  if (role === "ADMIN") return { level: "global" };
  if (role === "GERENTE" && branchCode) {
    return { level: "branch", branchCode };
  }
  if (role === "CAJERO" && branchCode) {
    return { level: "cashier", branchCode, userId };
  }
  return { level: "none" };
}

/** Which roles this actor is allowed to create. */
export function getCreatableRolesForActor(
  actorRole: UserRoleEnum,
): UserRoleEnum[] {
  if (actorRole === "ADMIN") return [...userRoleEnums];
  // Patch CRM-QA1. Un Gerente promueve a alguien de su propio equipo a Lider de
  // ventas: es la persona que sabe quien tiene la experiencia. No puede crear
  // ningun rol fuera de su piso comercial.
  if (actorRole === "GERENTE") return ["VENDEDOR", "LIDER_VENTAS"];
  return [];
}

export function canCreateUserRole(
  actorRole: UserRoleEnum,
  targetRole: UserRoleEnum,
): boolean {
  return getCreatableRolesForActor(actorRole).includes(targetRole);
}

/** Which branch codes this actor may assign a new user to. */
export function getAssignableBranchCodesForActor(
  actorRole: UserRoleEnum,
  actorBranchCode: string | null,
): string[] {
  if (actorRole === "ADMIN") return desiredBranches.map((branch) => branch.id);
  if (actorRole === "GERENTE") return actorBranchCode ? [actorBranchCode] : [];
  return [];
}

export function canCreateUserInBranch(
  actorRole: UserRoleEnum,
  actorBranchCode: string | null,
  targetBranchCode: string | null,
): boolean {
  if (actorRole === "ADMIN") return true;
  if (actorRole === "GERENTE") {
    return Boolean(targetBranchCode) && targetBranchCode === actorBranchCode;
  }
  return false;
}

export function canManageUsers(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE";
}

/**
 * Patch CRM-INT1 — dar de alta, renombrar y desactivar sucursales.
 *
 * Sólo el Administrador: una sucursal es el perímetro de alcance de todos los
 * demás roles, y un Gerente que pudiera crear sucursales podría crearse su
 * propio perímetro.
 */
export function canManageBranches(role: UserRoleEnum): boolean {
  return role === "ADMIN";
}

/**
 * Patch CRM-INT1 — mantener el catálogo general de motocicletas (marca,
 * modelo, versión, año, alta y baja).
 *
 * Es un dato de toda la empresa —lo leen el lead, el expediente, la campaña y
 * el alta de unidades de las doce sucursales—, así que lo mantiene quien tiene
 * alcance global. No da acceso a existencias ni a costos.
 */
export function canManageMotorcycleCatalog(role: UserRoleEnum): boolean {
  return role === "ADMIN";
}

/**
 * Patch CRM-INT1 — mover un cliente de una sucursal a otra.
 *
 * El cliente tiene **una** sucursal (`Customer.branchId`); no existe la
 * pertenencia múltiple y este parche no la introduce. Cambiarla decide qué
 * equipo lo ve, así que lo hace quien supervisa: el Administrador para
 * cualquiera, el Gerente sólo para los clientes de su propia sucursal (puede
 * cederlos, no tomar los de otra). La acción lo vuelve a comprobar.
 */
export function canChangeCustomerBranch(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE";
}

/**
 * Analytics / Dashboard KPIs and commercial Reports (Patch 3.7C.1).
 *
 * The operational Dashboard and Reportes are commercial surfaces, so they follow
 * CRM access: Admin (global), Manager (branch) and Seller (personal) see them,
 * scoped exactly like the CRM. Cashier and Accountant never read commercial
 * analytics — their dashboards stay inside Caja / Contabilidad respectively.
 */
export function canViewCommercialAnalytics(role: UserRoleEnum): boolean {
  return role !== "CALL_CENTER" && canOperateCrm(role);
}

/** Branch comparison is an Admin-only, cross-branch supervision view. */
export function canViewBranchPerformance(role: UserRoleEnum): boolean {
  return role === "ADMIN";
}

/** Seller ranking: Admin (global), Manager and Sales Lead (own branch). */
export function canViewSellerPerformance(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Patch CRM-AUD1 — los reportes comerciales.
 *
 * **Existe porque `/panel/reportes` decidía con un `if` escrito a mano dentro
 * de la página** (`roleEnum === "ADMIN" || roleEnum === "GERENTE"`), fuera de
 * este archivo. En cuanto la navegación empezó a ofrecer Reportes al Líder de
 * ventas, esa duplicación produjo lo peor de las dos opciones: un elemento de
 * menú visible que aterriza en una pantalla que dice «restringido».
 *
 * Un predicado nombrado es lo que impide que vuelva a pasar: la navegación y la
 * página preguntan lo mismo, en un solo sitio.
 *
 * **No es `canViewCommercialAnalytics`.** Aquel incluye al VENDEDOR porque el
 * Inicio le muestra sus propias cifras; Reportes es una lectura de sucursal y
 * corresponde a quien supervisa una.
 */
export function canViewCommercialReports(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Analytics visibility scope. Same three-level shape/semantics as
 * {@link CrmScope}: global (Admin) / branch (Manager) / personal (Seller sees
 * only their own commercial data).
 */
export function getAnalyticsScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
  userId: string,
): CrmScope {
  return getCrmScopeForUser(role, branchCode, userId);
}

/**
 * Marketing access. Admin and MARKETING manage campaigns; a Manager reads
 * campaigns scoped to their own branch. Every other role is blocked.
 *
 * Patch CRM-INT1 añade al Líder de ventas, con el mismo alcance de sucursal que
 * el Gerente: la conciliación de leads por campaña pide que quien supervisa el
 * piso confirme lo que su sucursal recibió, y no se confirma lo que no se ve.
 * No ve presupuesto ni gasto: `canViewCosts` sigue excluyéndolo.
 */
export function canViewMarketing(role: UserRoleEnum): boolean {
  return (
    role === "ADMIN" ||
    role === "GERENTE" ||
    role === "LIDER_VENTAS" ||
    role === "MARKETING"
  );
}

/**
 * Creating/updating/archiving a campaign is limited to Admin and MARKETING.
 *
 * Patch CRM-INT1 — **es la puerta del rol, no la autorización completa.** Para
 * un usuario MARKETING la acción exige además una concesión
 * `MARKETING_GESTIONAR_CAMPANAS` que cubra las sucursales de la campaña (ver
 * `src/server/permissions/service.ts`). El Administrador no necesita ninguna.
 */
export function canManageMarketing(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "MARKETING";
}

/**
 * Patch CRM-INT1 — registrar la cifra de leads que Marketing reporta por
 * campaña y sucursal. Mismo esquema que {@link canManageMarketing}: el rol abre
 * la puerta y, para MARKETING, una concesión `MARKETING_REPORTAR_LEADS` decide
 * en qué sucursales.
 */
export function canReportCampaignLeads(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "MARKETING";
}

/**
 * Patch CRM-INT1 — confirmar, desde la sucursal, cuántos leads llegaron de una
 * campaña. Es supervisión del piso comercial: Gerente y Líder de ventas, cada
 * uno **sólo en su sucursal** (la acción lo comprueba con `canAccessBranch`), y
 * el Administrador en cualquiera.
 */
export function canConfirmCampaignLeads(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS";
}

/**
 * Patch CRM-INT1 — la visión comercial de todas las sucursales: leads,
 * clientes, reservas, ventas e inventario, en cifras y listas sin datos de
 * contacto ni identidad.
 *
 * **Es lectura.** No concede ningún predicado de escritura del CRM: Marketing
 * sigue sin poder crear un lead, tocar un cliente ni mover inventario.
 */
export function canViewCommercialOverview(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "MARKETING";
}

/**
 * Patch CRM-INT1 — conceder y retirar permisos delegados (qué usuario de
 * Marketing edita qué, y en qué sucursales). Sólo el Administrador.
 */
export function canManageDelegatedPermissions(role: UserRoleEnum): boolean {
  return role === "ADMIN";
}

/**
 * Lead-level attribution is a reduced Marketing DTO, never general CRM access.
 * Managers keep aggregate campaign metrics but do not receive lead-level rows.
 */
export function canViewLeadAttribution(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "MARKETING";
}

export type MarketingScope =
  | { level: "global" }
  /** Manager / Sales Lead: own-branch and company-wide campaigns only. */
  | { level: "branch"; branchCode: string }
  | { level: "none" };

/**
 * Safe Marketing-only scope. MARKETING has cross-branch campaign/attribution
 * scope inside this module, but is not a global business-data role and remains
 * blocked by every CRM/operations/finance write predicate. A blocked role, or a
 * Manager without branch context, resolves to `none`.
 *
 * Patch CRM-INT1 — el Líder de ventas recibe el mismo alcance de sucursal que
 * el Gerente. La visibilidad global de MARKETING sobre el resto del negocio se
 * da por {@link canViewCommercialOverview}, en una pantalla de sólo lectura, y
 * no ensancha este alcance ni ningún otro.
 */
export function getMarketingScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
): MarketingScope {
  if (role === "ADMIN" || role === "MARKETING") {
    return { level: "global" };
  }
  if ((role === "GERENTE" || role === "LIDER_VENTAS") && branchCode) {
    return { level: "branch", branchCode };
  }
  return { level: "none" };
}

/**
 * Technical-support access. Admin supervises; SOPORTE_TECNICO operates the
 * isolated support area. No other role enters the module.
 */
export function canOperateSupport(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "SOPORTE_TECNICO";
}

/** Read-only, sanitized technical audit access inside the support module. */
export function canViewTechnicalAudit(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "SOPORTE_TECNICO";
}

export type SupportScope =
  | { level: "supervisory" }
  | { level: "global" }
  | { level: "none" };

/**
 * Support-only scope. Its global level applies exclusively to safe support
 * queries and never makes SOPORTE_TECNICO a global business-data role.
 */
export function getSupportScopeForUser(role: UserRoleEnum): SupportScope {
  if (role === "ADMIN") return { level: "supervisory" };
  if (role === "SOPORTE_TECNICO") return { level: "global" };
  return { level: "none" };
}

/** Every authenticated internal role may open an internal help-desk ticket. */
export function canCreateTicket(role: UserRoleEnum): boolean {
  return userRoleEnums.includes(role);
}

/** Every authenticated internal role may read tickets they own/participate in. */
export function canViewOwnTickets(role: UserRoleEnum): boolean {
  return userRoleEnums.includes(role);
}

/** Operational branch visibility; queries still exclude private cases. */
export function canViewBranchTickets(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "SOPORTE_TECNICO";
}

/** Cross-branch ticket visibility is isolated to supervision/support operation. */
export function canViewAllTickets(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "SOPORTE_TECNICO";
}

/** Soporte operates tickets; Admin retains explicit supervisory intervention. */
export function canOperateTickets(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "SOPORTE_TECNICO";
}

/** Creating a ticket never grants access to internal notes. */
export function canWriteInternalNote(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "SOPORTE_TECNICO";
}

export type TicketAccessScope =
  | { level: "global" }
  | { level: "branchOperational"; branchCode: string; userId: string }
  | { level: "personal"; userId: string };

/**
 * Ticket-only visibility scope. A Manager without a branch fails closed to an
 * empty branch while retaining own/participant visibility in the query layer.
 */
export function getTicketScopeForUser(
  session: Pick<SessionPayload, "roleEnum" | "uid" | "branchId">,
): TicketAccessScope {
  if (session.roleEnum === "ADMIN" || session.roleEnum === "SOPORTE_TECNICO") {
    return { level: "global" };
  }
  if (session.roleEnum === "GERENTE") {
    return {
      level: "branchOperational",
      branchCode: session.branchId === "all" ? "" : session.branchId,
      userId: session.uid,
    };
  }
  return { level: "personal", userId: session.uid };
}

/**
 * Financial audit visibility (Patch 4.0S-B1). Read-only history predicates:
 * they never widen Caja/Contabilidad operating access, and no support-ticket
 * permission grants anything here. The audit query layer still applies
 * branch/cashier scope on top of these role gates.
 */
export function canViewGlobalFinancialAudit(role: UserRoleEnum): boolean {
  return role === "ADMIN";
}

/** Accounting audit follows the ledger boundary exactly (Admin/Contador). */
export function canViewAccountingAudit(role: UserRoleEnum): boolean {
  return canViewAccountingLedger(role);
}

/**
 * Caja history: Admin supervises, Gerente reviews their branch, Cajero reads
 * only their own already-authorized sessions/documents/closings.
 */
export function canViewBranchCashAudit(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "GERENTE" || role === "CAJERO";
}

/**
 * Contabilidad access (Patch 3.5B), following ROLES.md §12:
 *
 * - Accountant and Admin run the whole accounting centre with global reach.
 * - Manager only *consults* accounting inventory and reports, filtered to their
 *   own branch: "los diarios, comprobantes y documentos globales quedan
 *   reservados para Contador y Administrador".
 * - Cashier and Seller never enter Contabilidad.
 */
export function canAccessContabilidad(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "CONTADOR" || role === "GERENTE";
}

/** Writing anywhere in Contabilidad is an Accountant/Admin act. */
export function canOperateContabilidad(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "CONTADOR";
}

/** Reviewing, posting, reconciling and closing are Accountant/Admin acts. */
export function canReviewContabilidad(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "CONTADOR";
}

/**
 * The accounting ledger proper — chart of accounts, journals, vouchers,
 * documents, expenses, payroll, banks, reconciliations, closings and third
 * parties. Reserved for Accountant and Admin; a Manager never reads it.
 */
export function canViewAccountingLedger(role: UserRoleEnum): boolean {
  return role === "ADMIN" || role === "CONTADOR";
}

/**
 * Valued inventory. ROLES.md is explicit: Accountant and Admin see costs
 * globally, Manager sees costs of their own branch only, Seller and Cashier
 * never. This mirrors {@link canViewCosts} and must stay in sync with it.
 */
export function canViewAccountingCosts(role: UserRoleEnum): boolean {
  return canViewCosts(role);
}

/**
 * Financial foundation (Patch FF1.0): numbering series and account mappings.
 *
 * These are accounting-administration settings, so they follow the ledger
 * boundary exactly — Accountant and Admin, nobody else. They are named
 * predicates rather than direct reuse so a later change to the foundation's
 * access does not silently move the whole ledger with it; today they delegate
 * and therefore grant no role anything it did not already have.
 */
export function canViewFinancialFoundation(role: UserRoleEnum): boolean {
  return canViewAccountingLedger(role);
}

/** Configuring a series or a mapping is a write inside Contabilidad. */
export function canConfigureFinancialFoundation(role: UserRoleEnum): boolean {
  return canOperateContabilidad(role);
}

export type ContabilidadScope =
  | { level: "global" }
  /** Manager: read-only, own branch, inventory and report summaries only. */
  | { level: "branchReadOnly"; branchCode: string }
  | { level: "none" };

/**
 * Safe Contabilidad scope. A blocked role, or a Manager without branch context,
 * resolves to `none` rather than widening to global.
 */
export function getContabilidadScopeForUser(
  role: UserRoleEnum,
  branchCode: string | null,
): ContabilidadScope {
  if (role === "ADMIN" || role === "CONTADOR") return { level: "global" };
  if (role === "GERENTE" && branchCode) {
    return { level: "branchReadOnly", branchCode };
  }
  return { level: "none" };
}
