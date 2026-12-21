import { migrateIntake } from "@/server/crm/lead-migration";
import { getPrisma } from "@/server/db/prisma";
const mode = process.argv[2] ?? "preview";
const { DATABASE_URL, CRM_ADMIN_ID, CRM_BRANCH_ID } = process.env;
if (!CRM_ADMIN_ID || !CRM_BRANCH_ID || !DATABASE_URL)
  throw Error("Falta configuración local");
const url = new URL(DATABASE_URL);
if (url.hostname !== "127.0.0.1" || url.pathname !== "/crmtest" || url.search)
  throw Error("Solo crmtest local");
if (mode !== "preview" && mode !== "rehearse" && mode !== "apply")
  throw Error("Modo no válido");
try {
  console.log(
    JSON.stringify(
      await migrateIntake(CRM_ADMIN_ID, mode, CRM_BRANCH_ID, process.argv[3]),
      null,
      2,
    ),
  );
} finally {
  await getPrisma().$disconnect();
}
