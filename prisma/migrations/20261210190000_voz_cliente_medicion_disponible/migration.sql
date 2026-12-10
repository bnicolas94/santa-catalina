-- AlterTable
ALTER TABLE "voz_evaluaciones_oportunidad" ADD COLUMN     "medicion_disponible" BOOLEAN NOT NULL DEFAULT true;

-- Mantiene los valores históricos intactos; sólo corrige su disponibilidad si nunca hubo criterio verificable.
UPDATE "voz_evaluaciones_oportunidad"
SET "medicion_disponible" = false
WHERE "criterio" IS NULL OR "criterio" = 'null'::jsonb;
