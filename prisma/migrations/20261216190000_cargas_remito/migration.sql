CREATE TABLE "cargas_remito" (
  "id" TEXT PRIMARY KEY,
  "numero" TEXT NOT NULL,
  "lado" TEXT NOT NULL CHECK ("lado" IN ('egreso','ingreso')),
  "origenId" TEXT NOT NULL,
  "destinoId" TEXT NOT NULL,
  "autorId" TEXT NOT NULL,
  "autor" TEXT NOT NULL,
  "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "nota" TEXT,
  "lineas" JSONB NOT NULL,
  CHECK ("origenId" <> "destinoId")
);
CREATE UNIQUE INDEX "cargas_remito_numero_lado_key" ON "cargas_remito" ("numero", "lado");
