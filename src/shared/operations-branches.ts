export const desiredBranches = [
  { id: "call-center", name: "Call Center" },
  { id: "bello-horizonte", name: "Bello Horizonte" },
  { id: "bonanza", name: "Bonanza" },
  { id: "ciudad-sandino", name: "Ciudad Sandino" },
  { id: "masaya", name: "Masaya" },
  { id: "mercedes", name: "Mercedes" },
  { id: "central", name: "Central" },
  { id: "multicentro", name: "Multicentro" },
  { id: "rosita", name: "Rosita" },
  { id: "suburbana", name: "Suburbana" },
  { id: "granada", name: "Granada" },
  { id: "carretera-masaya", name: "Carretera Masaya" },
  { id: "coyotepe", name: "Coyotepe" },
] as const;

export const legacyDemoBranches = [
  { id: "plaza-inter", name: "Plaza Inter" },
  { id: "rubenia", name: "Rubenia" },
  { id: "carretera-norte", name: "Carretera Norte" },
  { id: "el-coyotepe", name: "El Coyotepe" },
] as const;

export type DesiredBranchId = (typeof desiredBranches | typeof legacyDemoBranches)[number]["id"];
