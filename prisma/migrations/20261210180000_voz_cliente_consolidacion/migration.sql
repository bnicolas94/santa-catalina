-- AlterTable
ALTER TABLE "voz_oportunidades" ADD COLUMN     "criterio_medicion" JSONB,
ADD COLUMN     "principal_id" TEXT,
ADD COLUMN     "senal_clave" VARCHAR(500);

-- AlterTable
ALTER TABLE "voz_evaluaciones_oportunidad" ADD COLUMN     "criterio" JSONB,
ADD COLUMN     "oportunidad_version" INTEGER;

-- CreateTable
CREATE TABLE "voz_exclusiones_oportunidad" (
    "oportunidad_id" TEXT NOT NULL,
    "opinion_id" TEXT NOT NULL,
    "motivo" VARCHAR(1000) NOT NULL,
    "actor_id" TEXT NOT NULL,
    "creada_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revertida_at" TIMESTAMP(3),
    "revertida_por_id" TEXT,
    "reversion_motivo" VARCHAR(1000),

    CONSTRAINT "voz_exclusiones_oportunidad_pkey" PRIMARY KEY ("oportunidad_id","opinion_id")
);

-- CreateIndex
CREATE INDEX "voz_exclusiones_oportunidad_opinion_id_idx" ON "voz_exclusiones_oportunidad"("opinion_id");

-- CreateIndex
CREATE INDEX "voz_oportunidades_senal_clave_estado_idx" ON "voz_oportunidades"("senal_clave", "estado");

-- CreateIndex
CREATE INDEX "voz_oportunidades_principal_id_idx" ON "voz_oportunidades"("principal_id");

-- AddForeignKey
ALTER TABLE "voz_oportunidades" ADD CONSTRAINT "voz_oportunidades_principal_id_fkey" FOREIGN KEY ("principal_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_exclusiones_oportunidad" ADD CONSTRAINT "voz_exclusiones_oportunidad_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_exclusiones_oportunidad" ADD CONSTRAINT "voz_exclusiones_oportunidad_opinion_id_fkey" FOREIGN KEY ("opinion_id") REFERENCES "voz_opiniones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

