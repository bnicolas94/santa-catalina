CREATE TABLE "planificaciones_fiestas" (
    "id" TEXT NOT NULL,
    "campania" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'SIMULADO',
    "escenarioId" TEXT NOT NULL,
    "escenarioSnapshot" JSONB NOT NULL,
    "fuentesSnapshot" JSONB NOT NULL,
    "configuracion" JSONB NOT NULL,
    "resultado" JSONB NOT NULL,
    "motivo" TEXT,
    "id_autor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "planificaciones_fiestas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "planificaciones_fiestas_id_autor_campania_version_key" ON "planificaciones_fiestas"("id_autor", "campania", "version");
CREATE INDEX "planificaciones_fiestas_id_autor_createdAt_idx" ON "planificaciones_fiestas"("id_autor", "createdAt");
ALTER TABLE "planificaciones_fiestas" ADD CONSTRAINT "planificaciones_fiestas_id_autor_fkey" FOREIGN KEY ("id_autor") REFERENCES "empleados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
