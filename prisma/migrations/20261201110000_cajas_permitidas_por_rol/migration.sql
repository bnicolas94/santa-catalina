ALTER TABLE "roles_empleado"
    ADD COLUMN "limitar_cajas" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "cajas_roles_empleado" (
    "id_rol" TEXT NOT NULL,
    "id_caja" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cajas_roles_empleado_pkey" PRIMARY KEY ("id_rol", "id_caja")
);

CREATE INDEX "cajas_roles_empleado_id_caja_idx"
    ON "cajas_roles_empleado"("id_caja");

ALTER TABLE "cajas_roles_empleado"
    ADD CONSTRAINT "cajas_roles_empleado_id_rol_fkey"
    FOREIGN KEY ("id_rol") REFERENCES "roles_empleado"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "cajas_roles_empleado"
    ADD CONSTRAINT "cajas_roles_empleado_id_caja_fkey"
    FOREIGN KEY ("id_caja") REFERENCES "saldos_caja"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
