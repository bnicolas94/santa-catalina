-- CreateEnum
CREATE TYPE "VozTipoOpinion" AS ENUM ('LIBRE', 'VINCULADA');

-- CreateEnum
CREATE TYPE "VozEstadoCaso" AS ENUM ('NUEVA', 'REVISADA', 'PENDIENTE_CONTACTO', 'EN_GESTION', 'RESUELTA', 'CERRADA_SIN_INTERVENCION');

-- CreateEnum
CREATE TYPE "VozEstadoOportunidad" AS ENUM ('DETECTADA', 'EN_ANALISIS', 'ACCION_PLANIFICADA', 'EN_EJECUCION', 'EN_SEGUIMIENTO', 'CERRADA');

-- CreateEnum
CREATE TYPE "VozPrioridad" AS ENUM ('BAJA', 'MEDIA', 'ALTA', 'CRITICA');

-- AlterTable
ALTER TABLE "roles_empleado" ADD COLUMN     "permiso_voz_casos" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "permiso_voz_configuracion" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "permiso_voz_estadisticas" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "permiso_voz_invitaciones" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "permiso_voz_oportunidades" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "permiso_voz_ver" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "voz_formulario_versiones" (
    "id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "publicada_at" TIMESTAMP(3),
    "creada_por_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_formulario_versiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_preguntas" (
    "id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "codigo" VARCHAR(80) NOT NULL,
    "texto" VARCHAR(500) NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "orden" INTEGER NOT NULL,
    "obligatoria" BOOLEAN NOT NULL DEFAULT false,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "opciones" JSONB,
    "condiciones" JSONB,

    CONSTRAINT "voz_preguntas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_categorias" (
    "id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "codigo" VARCHAR(80) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "padre_id" TEXT,
    "orden" INTEGER NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "voz_categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_pedidos_externos" (
    "id" TEXT NOT NULL,
    "spreadsheet_id" TEXT NOT NULL,
    "hoja" VARCHAR(80) NOT NULL,
    "external_id" TEXT NOT NULL,
    "fila_origen" INTEGER,
    "fecha_compra" VARCHAR(10),
    "fecha_entrega" VARCHAR(10),
    "ubicacion_id" TEXT,
    "ubicacion_texto" TEXT,
    "modalidad" TEXT,
    "canal" TEXT,
    "productos" JSONB,
    "estado_fuente" TEXT,
    "nombre_cliente" VARCHAR(150),
    "telefono_cliente" VARCHAR(50),
    "huella_fuente" TEXT,
    "fotografiado_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_pedidos_externos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_invitaciones" (
    "id" TEXT NOT NULL,
    "pedido_externo_id" TEXT NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "vence_at" TIMESTAMP(3) NOT NULL,
    "enviada_at" TIMESTAMP(3),
    "respondida_at" TIMESTAMP(3),
    "revocada_at" TIMESTAMP(3),
    "creada_por_id" TEXT NOT NULL,
    "enviada_por_id" TEXT,
    "revocada_por_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_invitaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_enlaces_generales" (
    "id" TEXT NOT NULL,
    "codigo" VARCHAR(64) NOT NULL,
    "ubicacion_id" TEXT,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "vence_at" TIMESTAMP(3),
    "creado_por_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_enlaces_generales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_opiniones" (
    "id" TEXT NOT NULL,
    "tipo" "VozTipoOpinion" NOT NULL,
    "formulario_id" TEXT NOT NULL,
    "invitacion_id" TEXT,
    "pedido_externo_id" TEXT,
    "ubicacion_id" TEXT,
    "enlace_general_id" TEXT,
    "calificacion" INTEGER NOT NULL,
    "recompra" VARCHAR(10),
    "comentario" VARCHAR(4000),
    "desea_contacto" BOOLEAN NOT NULL DEFAULT false,
    "usar_contacto_pedido" BOOLEAN NOT NULL DEFAULT false,
    "contacto_nombre" VARCHAR(150),
    "contacto_telefono" VARCHAR(50),
    "prioridad" "VozPrioridad" NOT NULL DEFAULT 'BAJA',
    "riesgo_alimentario" BOOLEAN NOT NULL DEFAULT false,
    "revisada_at" TIMESTAMP(3),
    "registro_error_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_opiniones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_respuestas_pregunta" (
    "id" TEXT NOT NULL,
    "opinion_id" TEXT NOT NULL,
    "pregunta_id" TEXT NOT NULL,
    "valor" JSONB NOT NULL,

    CONSTRAINT "voz_respuestas_pregunta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_opinion_categorias" (
    "opinion_id" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,

    CONSTRAINT "voz_opinion_categorias_pkey" PRIMARY KEY ("opinion_id","categoria_id")
);

-- CreateTable
CREATE TABLE "voz_casos" (
    "id" TEXT NOT NULL,
    "opinion_id" TEXT NOT NULL,
    "estado" "VozEstadoCaso" NOT NULL DEFAULT 'NUEVA',
    "prioridad" "VozPrioridad" NOT NULL DEFAULT 'BAJA',
    "responsable_id" TEXT,
    "observacion_interna" VARCHAR(4000),
    "contacto_at" TIMESTAMP(3),
    "solucion" VARCHAR(4000),
    "compensacion_tipo" VARCHAR(40),
    "compensacion_detalle" VARCHAR(1000),
    "resuelta_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voz_casos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_eventos_caso" (
    "id" TEXT NOT NULL,
    "caso_id" TEXT NOT NULL,
    "accion" VARCHAR(60) NOT NULL,
    "estado_antes" "VozEstadoCaso",
    "estado_despues" "VozEstadoCaso",
    "detalle" JSONB,
    "actor_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_eventos_caso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_oportunidades" (
    "id" TEXT NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "descripcion" VARCHAR(4000),
    "categoria_id" TEXT,
    "ubicacion_id" TEXT,
    "modalidad" VARCHAR(80),
    "producto_clave" VARCHAR(150),
    "clave_problema" VARCHAR(500),
    "clave_activa" VARCHAR(500),
    "casos_detectados" INTEGER NOT NULL DEFAULT 0,
    "area_responsable" VARCHAR(150),
    "responsable_id" TEXT,
    "prioridad" "VozPrioridad" NOT NULL DEFAULT 'MEDIA',
    "estado" "VozEstadoOportunidad" NOT NULL DEFAULT 'DETECTADA',
    "causa_raiz" VARCHAR(4000),
    "accion_correctiva" VARCHAR(4000),
    "accion_preventiva" VARCHAR(4000),
    "fecha_limite" VARCHAR(10),
    "fecha_seguimiento" VARCHAR(10),
    "resultado" VARCHAR(4000),
    "efectividad_verificada" BOOLEAN NOT NULL DEFAULT false,
    "creada_por_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voz_oportunidades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_oportunidad_opiniones" (
    "oportunidad_id" TEXT NOT NULL,
    "opinion_id" TEXT NOT NULL,

    CONSTRAINT "voz_oportunidad_opiniones_pkey" PRIMARY KEY ("oportunidad_id","opinion_id")
);

-- CreateTable
CREATE TABLE "voz_configuracion" (
    "clave" VARCHAR(80) NOT NULL,
    "valor" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "actualizado_por_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voz_configuracion_pkey" PRIMARY KEY ("clave")
);

-- CreateTable
CREATE TABLE "voz_auditoria" (
    "id" TEXT NOT NULL,
    "entidad" VARCHAR(80) NOT NULL,
    "entidad_id" TEXT NOT NULL,
    "accion" VARCHAR(80) NOT NULL,
    "actor_id" TEXT NOT NULL,
    "detalle" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voz_auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voz_limites_publicos" (
    "clave_hash" VARCHAR(64) NOT NULL,
    "ventana_at" TIMESTAMP(3) NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "voz_limites_publicos_pkey" PRIMARY KEY ("clave_hash","ventana_at")
);

-- CreateIndex
CREATE UNIQUE INDEX "voz_formulario_versiones_numero_key" ON "voz_formulario_versiones"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "voz_preguntas_formulario_id_codigo_key" ON "voz_preguntas"("formulario_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "voz_preguntas_formulario_id_orden_key" ON "voz_preguntas"("formulario_id", "orden");

-- CreateIndex
CREATE INDEX "voz_categorias_padre_id_idx" ON "voz_categorias"("padre_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_categorias_formulario_id_codigo_key" ON "voz_categorias"("formulario_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "voz_categorias_id_formulario_id_key" ON "voz_categorias"("id", "formulario_id");

-- CreateIndex
CREATE INDEX "voz_pedidos_externos_fecha_entrega_ubicacion_id_idx" ON "voz_pedidos_externos"("fecha_entrega", "ubicacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_pedidos_externos_spreadsheet_id_hoja_external_id_key" ON "voz_pedidos_externos"("spreadsheet_id", "hoja", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_invitaciones_token_hash_key" ON "voz_invitaciones"("token_hash");

-- CreateIndex
CREATE INDEX "voz_invitaciones_pedido_externo_id_created_at_idx" ON "voz_invitaciones"("pedido_externo_id", "created_at");

-- CreateIndex
CREATE INDEX "voz_invitaciones_vence_at_respondida_at_revocada_at_idx" ON "voz_invitaciones"("vence_at", "respondida_at", "revocada_at");

-- CreateIndex
CREATE UNIQUE INDEX "voz_enlaces_generales_codigo_key" ON "voz_enlaces_generales"("codigo");

-- CreateIndex
CREATE INDEX "voz_enlaces_generales_ubicacion_id_activo_idx" ON "voz_enlaces_generales"("ubicacion_id", "activo");

-- CreateIndex
CREATE UNIQUE INDEX "voz_opiniones_invitacion_id_key" ON "voz_opiniones"("invitacion_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_opiniones_pedido_externo_id_key" ON "voz_opiniones"("pedido_externo_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_opiniones_registro_error_id_key" ON "voz_opiniones"("registro_error_id");

-- CreateIndex
CREATE INDEX "voz_opiniones_created_at_calificacion_idx" ON "voz_opiniones"("created_at", "calificacion");

-- CreateIndex
CREATE INDEX "voz_opiniones_ubicacion_id_created_at_idx" ON "voz_opiniones"("ubicacion_id", "created_at");

-- CreateIndex
CREATE INDEX "voz_opiniones_enlace_general_id_created_at_idx" ON "voz_opiniones"("enlace_general_id", "created_at");

-- CreateIndex
CREATE INDEX "voz_opiniones_prioridad_revisada_at_idx" ON "voz_opiniones"("prioridad", "revisada_at");

-- CreateIndex
CREATE INDEX "voz_respuestas_pregunta_pregunta_id_idx" ON "voz_respuestas_pregunta"("pregunta_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_respuestas_pregunta_opinion_id_pregunta_id_key" ON "voz_respuestas_pregunta"("opinion_id", "pregunta_id");

-- CreateIndex
CREATE INDEX "voz_opinion_categorias_categoria_id_idx" ON "voz_opinion_categorias"("categoria_id");

-- CreateIndex
CREATE UNIQUE INDEX "voz_casos_opinion_id_key" ON "voz_casos"("opinion_id");

-- CreateIndex
CREATE INDEX "voz_casos_estado_prioridad_created_at_idx" ON "voz_casos"("estado", "prioridad", "created_at");

-- CreateIndex
CREATE INDEX "voz_casos_responsable_id_estado_idx" ON "voz_casos"("responsable_id", "estado");

-- CreateIndex
CREATE INDEX "voz_eventos_caso_caso_id_created_at_idx" ON "voz_eventos_caso"("caso_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "voz_oportunidades_clave_activa_key" ON "voz_oportunidades"("clave_activa");

-- CreateIndex
CREATE INDEX "voz_oportunidades_estado_prioridad_created_at_idx" ON "voz_oportunidades"("estado", "prioridad", "created_at");

-- CreateIndex
CREATE INDEX "voz_oportunidades_categoria_id_ubicacion_id_modalidad_idx" ON "voz_oportunidades"("categoria_id", "ubicacion_id", "modalidad");

-- CreateIndex
CREATE INDEX "voz_oportunidad_opiniones_opinion_id_idx" ON "voz_oportunidad_opiniones"("opinion_id");

-- CreateIndex
CREATE INDEX "voz_auditoria_entidad_entidad_id_created_at_idx" ON "voz_auditoria"("entidad", "entidad_id", "created_at");

-- CreateIndex
CREATE INDEX "voz_auditoria_actor_id_created_at_idx" ON "voz_auditoria"("actor_id", "created_at");

-- AddForeignKey
ALTER TABLE "voz_preguntas" ADD CONSTRAINT "voz_preguntas_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "voz_formulario_versiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_categorias" ADD CONSTRAINT "voz_categorias_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "voz_formulario_versiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_categorias" ADD CONSTRAINT "voz_categorias_padre_id_formulario_id_fkey" FOREIGN KEY ("padre_id", "formulario_id") REFERENCES "voz_categorias"("id", "formulario_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_pedidos_externos" ADD CONSTRAINT "voz_pedidos_externos_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_invitaciones" ADD CONSTRAINT "voz_invitaciones_pedido_externo_id_fkey" FOREIGN KEY ("pedido_externo_id") REFERENCES "voz_pedidos_externos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_invitaciones" ADD CONSTRAINT "voz_invitaciones_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "voz_formulario_versiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_enlaces_generales" ADD CONSTRAINT "voz_enlaces_generales_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_formulario_id_fkey" FOREIGN KEY ("formulario_id") REFERENCES "voz_formulario_versiones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_invitacion_id_fkey" FOREIGN KEY ("invitacion_id") REFERENCES "voz_invitaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_pedido_externo_id_fkey" FOREIGN KEY ("pedido_externo_id") REFERENCES "voz_pedidos_externos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_enlace_general_id_fkey" FOREIGN KEY ("enlace_general_id") REFERENCES "voz_enlaces_generales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_registro_error_id_fkey" FOREIGN KEY ("registro_error_id") REFERENCES "registros_error"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_respuestas_pregunta" ADD CONSTRAINT "voz_respuestas_pregunta_opinion_id_fkey" FOREIGN KEY ("opinion_id") REFERENCES "voz_opiniones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_respuestas_pregunta" ADD CONSTRAINT "voz_respuestas_pregunta_pregunta_id_fkey" FOREIGN KEY ("pregunta_id") REFERENCES "voz_preguntas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opinion_categorias" ADD CONSTRAINT "voz_opinion_categorias_opinion_id_fkey" FOREIGN KEY ("opinion_id") REFERENCES "voz_opiniones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_opinion_categorias" ADD CONSTRAINT "voz_opinion_categorias_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "voz_categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_casos" ADD CONSTRAINT "voz_casos_opinion_id_fkey" FOREIGN KEY ("opinion_id") REFERENCES "voz_opiniones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_eventos_caso" ADD CONSTRAINT "voz_eventos_caso_caso_id_fkey" FOREIGN KEY ("caso_id") REFERENCES "voz_casos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidades" ADD CONSTRAINT "voz_oportunidades_categoria_id_fkey" FOREIGN KEY ("categoria_id") REFERENCES "voz_categorias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidades" ADD CONSTRAINT "voz_oportunidades_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidad_opiniones" ADD CONSTRAINT "voz_oportunidad_opiniones_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "voz_oportunidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voz_oportunidad_opiniones" ADD CONSTRAINT "voz_oportunidad_opiniones_opinion_id_fkey" FOREIGN KEY ("opinion_id") REFERENCES "voz_opiniones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reglas de integridad que Prisma no expresa en el schema.
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_calificacion_check" CHECK ("calificacion" BETWEEN 1 AND 5);
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_recompra_check" CHECK ("recompra" IS NULL OR "recompra" IN ('SI', 'TAL_VEZ', 'NO'));
ALTER TABLE "voz_opiniones" ADD CONSTRAINT "voz_opiniones_origen_check" CHECK (
    ("tipo" = 'LIBRE' AND "invitacion_id" IS NULL AND "pedido_externo_id" IS NULL)
    OR ("tipo" = 'VINCULADA' AND "invitacion_id" IS NOT NULL AND "pedido_externo_id" IS NOT NULL AND "enlace_general_id" IS NULL)
);
ALTER TABLE "voz_limites_publicos" ADD CONSTRAINT "voz_limites_publicos_intentos_check" CHECK ("intentos" >= 0);
ALTER TABLE "voz_oportunidades" ADD CONSTRAINT "voz_oportunidades_casos_check" CHECK ("casos_detectados" >= 0);
