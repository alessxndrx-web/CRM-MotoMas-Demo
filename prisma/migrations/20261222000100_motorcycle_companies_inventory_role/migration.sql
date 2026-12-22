ALTER TYPE "UserRole" ADD VALUE 'INVENTARIANTE';

CREATE TYPE "MotorcycleCompany" AS ENUM ('MOTOMAS', 'GM_MOTOS');

ALTER TABLE "motorcycle_units"
    ADD COLUMN "company" "MotorcycleCompany",
    ADD COLUMN "inventory_company" "MotorcycleCompany";

ALTER TABLE "inventory_movements"
    ADD COLUMN "company" "MotorcycleCompany",
    ADD COLUMN "inventory_company" "MotorcycleCompany",
    ADD COLUMN "previous_inventory_company" "MotorcycleCompany";
