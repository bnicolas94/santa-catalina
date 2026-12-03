CREATE TABLE "asignaciones_equipos_productivos" (
    "id" TEXT NOT NULL,
    "id_empleado" TEXT NOT NULL,
    "unidad" TEXT NOT NULL,
    "desde" TIMESTAMP(3) NOT NULL,
    "hasta" TIMESTAMP(3),
    "porcentaje" INTEGER NOT NULL DEFAULT 100,
    "retrospectiva" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "asignaciones_equipos_productivos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asignaciones_equipos_productivos_porcentaje_check" CHECK ("porcentaje" BETWEEN 1 AND 100),
    CONSTRAINT "asignaciones_equipos_productivos_rango_check" CHECK ("hasta" IS NULL OR "hasta" >= "desde"),
    CONSTRAINT "asignaciones_equipos_productivos_unidad_check" CHECK ("unidad" IN ('gutierrez', 'villa_elisa', 'sin_capacidad')),
    CONSTRAINT "asignaciones_equipos_productivos_exclusion_check" CHECK ("unidad" <> 'sin_capacidad' OR "porcentaje" = 100)
);
CREATE INDEX "asignaciones_equipos_productivos_id_empleado_desde_hasta_idx" ON "asignaciones_equipos_productivos"("id_empleado", "desde", "hasta");
ALTER TABLE "asignaciones_equipos_productivos" ADD CONSTRAINT "asignaciones_equipos_productivos_id_empleado_fkey" FOREIGN KEY ("id_empleado") REFERENCES "empleados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "auditoria_equipos_productivos" (
    "id" TEXT NOT NULL,
    "asignacionId" TEXT NOT NULL,
    "accion" TEXT NOT NULL,
    "anterior" JSONB,
    "posterior" JSONB,
    "id_autor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auditoria_equipos_productivos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "auditoria_equipos_productivos_asignacionId_createdAt_idx" ON "auditoria_equipos_productivos"("asignacionId", "createdAt");
ALTER TABLE "auditoria_equipos_productivos" ADD CONSTRAINT "auditoria_equipos_productivos_id_autor_fkey" FOREIGN KEY ("id_autor") REFERENCES "empleados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
