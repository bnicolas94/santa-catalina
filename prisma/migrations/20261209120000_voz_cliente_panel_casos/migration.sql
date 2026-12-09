ALTER TABLE "voz_casos"
  ADD COLUMN "inconveniente" VARCHAR(4000),
  ADD COLUMN "error_confirmado" BOOLEAN,
  ADD COLUMN "solucion_aceptada" BOOLEAN,
  ADD COLUMN "seguimiento_at" TIMESTAMP(3),
  ADD COLUMN "cierre_motivo" VARCHAR(1000),
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "voz_compensaciones" (
  "id" TEXT NOT NULL,
  "caso_id" TEXT NOT NULL,
  "tipo" VARCHAR(30) NOT NULL,
  "estado" VARCHAR(20) NOT NULL,
  "importe" DECIMAL(14,2),
  "descripcion" VARCHAR(1000) NOT NULL,
  "observacion" VARCHAR(2000),
  "actor_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "voz_compensaciones_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "voz_compensaciones_caso_id_created_at_idx" ON "voz_compensaciones"("caso_id", "created_at");
CREATE INDEX "voz_casos_seguimiento_at_estado_idx" ON "voz_casos"("seguimiento_at", "estado");
ALTER TABLE "voz_compensaciones" ADD CONSTRAINT "voz_compensaciones_caso_id_fkey" FOREIGN KEY ("caso_id") REFERENCES "voz_casos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "voz_compensaciones" ADD CONSTRAINT "voz_compensaciones_estado_check" CHECK ("estado" IN ('OFRECIDA','ACEPTADA','APLICADA','RECHAZADA'));
ALTER TABLE "voz_compensaciones" ADD CONSTRAINT "voz_compensaciones_tipo_check" CHECK ("tipo" IN ('DESCUENTO','REPOSICION','VALE','REINTEGRO','OTRA'));
ALTER TABLE "voz_compensaciones" ADD CONSTRAINT "voz_compensaciones_importe_check" CHECK ("importe" IS NULL OR "importe" >= 0);
ALTER TABLE "voz_casos" ADD CONSTRAINT "voz_casos_version_check" CHECK ("version" >= 1);
