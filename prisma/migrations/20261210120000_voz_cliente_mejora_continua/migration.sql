-- AlterTable
ALTER TABLE "voz_categorias" ADD COLUMN     "identidad_semantica" VARCHAR(160);

-- AlterTable
ALTER TABLE "voz_casos" ADD COLUMN     "producto_afectado" VARCHAR(150);

-- AlterTable
ALTER TABLE "voz_oportunidades" ADD COLUMN     "canal" VARCHAR(80),
ADD COLUMN     "causa_preliminar" VARCHAR(4000),
ADD COLUMN     "cerrada_at" TIMESTAMP(3),
ADD COLUMN     "cinco_porques" JSONB,
ADD COLUMN     "dimension" VARCHAR(30),
ADD COLUMN     "evidencia_causa" VARCHAR(4000),
ADD COLUMN     "factores" VARCHAR(4000),
ADD COLUMN     "investigacion" VARCHAR(4000),
ADD COLUMN     "lote_confirmado_id" TEXT,
ADD COLUMN     "origen" VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "primera_deteccion_at" TIMESTAMP(3),
ADD COLUMN     "problema" VARCHAR(4000),
ADD COLUMN     "reincide_de_id" TEXT,
ADD COLUMN     "riesgo_alimentario" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ultima_incidencia_at" TIMESTAMP(3),
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "voz_acciones_oportunidad" (
    "id" TEXT NOT NULL,
    "oportunidad_id" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "descripcion" VARCHAR(4000) NOT NULL,
    "responsable_id" TEXT,
    "area" VARCHAR(150),
    "inicio_previsto" VARCHAR(10),
    "fecha_limite" VARCHAR(10),
    "ejecutada_at" TIMESTAMP(3),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    "evidencia" VARCHAR(4000),
    "observaciones" VARCHAR(4000),
    "cancelacion_motivo" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voz_acciones_oportunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_evaluaciones_oportunidad" (
    "id" TEXT NOT NULL,
    "oportunidad_id" TEXT NOT NULL,
    "indicador" VARCHAR(500) NOT NULL,
    "anterior_desde" VARCHAR(10) NOT NULL,
    "anterior_hasta" VARCHAR(10) NOT NULL,
    "posterior_desde" VARCHAR(10) NOT NULL,
    "posterior_hasta" VARCHAR(10) NOT NULL,
    "intervencion_at" TIMESTAMP(3) NOT NULL,
    "opiniones_antes" INTEGER NOT NULL,
    "incidencias_antes" INTEGER NOT NULL,
    "opiniones_despues" INTEGER NOT NULL,
    "incidencias_despues" INTEGER NOT NULL,
    "tasa_antes" DOUBLE PRECISION,
    "tasa_despues" DOUBLE PRECISION,
    "variacion_relativa" DOUBLE PRECISION,
    "variacion_puntos" DOUBLE PRECISION,
    "resultado" VARCHAR(30) NOT NULL,
    "esperado" VARCHAR(2000),
    "observado" VARCHAR(2000),
    "evaluacion_responsable" VARCHAR(4000),
    "evidencia" VARCHAR(4000),
    "conclusion" VARCHAR(4000) NOT NULL,
    "actor_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_evaluaciones_oportunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_eventos_oportunidad" (
    "id" TEXT NOT NULL,
    "oportunidad_id" TEXT NOT NULL,
    "accion" VARCHAR(80) NOT NULL,
    "actor_id" TEXT NOT NULL,
    "antes" JSONB,
    "despues" JSONB,
    "justificacion" VARCHAR(1000),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_eventos_oportunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_oportunidad_errores" (
    "oportunidad_id" TEXT NOT NULL,
    "registro_id" TEXT NOT NULL,

    CONSTRAINT "voz_oportunidad_errores_pkey" PRIMARY KEY ("oportunidad_id","registro_id")
);

-- CreateTable
CREATE TABLE "voz_ejecuciones_recurrencia" (
    "id" TEXT NOT NULL,
    "inicio_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fin_at" TIMESTAMP(3),
    "estado" VARCHAR(20) NOT NULL DEFAULT 'EN_CURSO',
    "origen" VARCHAR(20) NOT NULL,
    "actor_id" TEXT,
    "opiniones_analizadas" INTEGER NOT NULL DEFAULT 0,
    "creadas" INTEGER NOT NULL DEFAULT 0,
    "actualizadas" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(1000),

    CONSTRAINT "voz_ejecuciones_recurrencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "voz_acciones_oportunidad_oportunidad_id_estado_idx" ON "voz_acciones_oportunidad"("oportunidad_id", "estado");

-- CreateIndex
CREATE INDEX "voz_acciones_oportunidad_fecha_limite_estado_idx" ON "voz_acciones_oportunidad"("fecha_limite", "estado");

-- CreateIndex
CREATE INDEX "voz_evaluaciones_oportunidad_oportunidad_id_created_at_idx" ON "voz_evaluaciones_oportunidad"("oportunidad_id", "created_at");

-- CreateIndex
CREATE INDEX "voz_eventos_oportunidad_oportunidad_id_created_at_idx" ON "voz_eventos_oportunidad"("oportunidad_id", "created_at");

-- CreateIndex
CREATE INDEX "voz_oportunidad_errores_registro_id_idx" ON "voz_oportunidad_errores"("registro_id");

-- CreateIndex
CREATE INDEX "voz_ejecuciones_recurrencia_inicio_at_idx" ON "voz_ejecuciones_recurrencia"("inicio_at");

-- CreateIndex
CREATE INDEX "voz_oportunidades_estado_fecha_limite_idx" ON "voz_oportunidades"("estado", "fecha_limite");

-- CreateIndex
CREATE INDEX "voz_oportunidades_reincide_de_id_idx" ON "voz_oportunidades"("reincide_de_id");

-- CreateIndex
CREATE INDEX "voz_oportunidades_lote_confirmado_id_idx" ON "voz_oportunidades"("lote_confirmado_id");

-- AddForeignKey
ALTER TABLE "voz_oportunidades" ADD CONSTRAINT "voz_oportunidades_reincide_de_id_fkey" FOREIGN KEY ("reincide_de_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidades" ADD CONSTRAINT "voz_oportunidades_lote_confirmado_id_fkey" FOREIGN KEY ("lote_confirmado_id") REFERENCES "lotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_acciones_oportunidad" ADD CONSTRAINT "voz_acciones_oportunidad_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_evaluaciones_oportunidad" ADD CONSTRAINT "voz_evaluaciones_oportunidad_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_eventos_oportunidad" ADD CONSTRAINT "voz_eventos_oportunidad_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidad_errores" ADD CONSTRAINT "voz_oportunidad_errores_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidad_errores" ADD CONSTRAINT "voz_oportunidad_errores_registro_id_fkey" FOREIGN KEY ("registro_id") REFERENCES "registros_error"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
