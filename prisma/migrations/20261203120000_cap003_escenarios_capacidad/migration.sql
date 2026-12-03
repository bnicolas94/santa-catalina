CREATE TABLE "escenarios_capacidad_productiva" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "parametros" JSONB NOT NULL,
    "fuentes" JSONB NOT NULL,
    "resultado" JSONB NOT NULL,
    "id_autor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "escenarios_capacidad_productiva_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "escenarios_capacidad_productiva_id_autor_createdAt_idx" ON "escenarios_capacidad_productiva"("id_autor", "createdAt");
ALTER TABLE "escenarios_capacidad_productiva" ADD CONSTRAINT "escenarios_capacidad_productiva_id_autor_fkey" FOREIGN KEY ("id_autor") REFERENCES "empleados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
