-- CreateTable
CREATE TABLE "transferencias_insumo" (
    "id" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "observaciones" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "id_origen" TEXT NOT NULL,
    "id_destino" TEXT NOT NULL,
    "id_registrado_por" TEXT,

    CONSTRAINT "transferencias_insumo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transferencias_insumo_detalle" (
    "id" TEXT NOT NULL,
    "id_transferencia" TEXT NOT NULL,
    "id_insumo" TEXT NOT NULL,
    "cantidad" DOUBLE PRECISION NOT NULL,
    "cantidad_secundaria" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "costo_unitario" DOUBLE PRECISION NOT NULL,
    "id_movimiento_salida" TEXT NOT NULL,
    "id_movimiento_entrada" TEXT NOT NULL,

    CONSTRAINT "transferencias_insumo_detalle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transferencias_insumo_fecha_idx" ON "transferencias_insumo"("fecha");

-- CreateIndex
CREATE INDEX "transferencias_insumo_id_origen_fecha_idx" ON "transferencias_insumo"("id_origen", "fecha");

-- CreateIndex
CREATE INDEX "transferencias_insumo_id_destino_fecha_idx" ON "transferencias_insumo"("id_destino", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "transferencias_insumo_detalle_id_movimiento_salida_key" ON "transferencias_insumo_detalle"("id_movimiento_salida");

-- CreateIndex
CREATE UNIQUE INDEX "transferencias_insumo_detalle_id_movimiento_entrada_key" ON "transferencias_insumo_detalle"("id_movimiento_entrada");

-- CreateIndex
CREATE UNIQUE INDEX "transferencias_insumo_detalle_id_transferencia_id_insumo_key" ON "transferencias_insumo_detalle"("id_transferencia", "id_insumo");

-- AddForeignKey
ALTER TABLE "transferencias_insumo" ADD CONSTRAINT "transferencias_insumo_id_origen_fkey" FOREIGN KEY ("id_origen") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_insumo" ADD CONSTRAINT "transferencias_insumo_id_destino_fkey" FOREIGN KEY ("id_destino") REFERENCES "ubicaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_insumo" ADD CONSTRAINT "transferencias_insumo_id_registrado_por_fkey" FOREIGN KEY ("id_registrado_por") REFERENCES "empleados"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_insumo_detalle" ADD CONSTRAINT "transferencias_insumo_detalle_id_transferencia_fkey" FOREIGN KEY ("id_transferencia") REFERENCES "transferencias_insumo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_insumo_detalle" ADD CONSTRAINT "transferencias_insumo_detalle_id_insumo_fkey" FOREIGN KEY ("id_insumo") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_insumo_detalle" ADD CONSTRAINT "transferencias_insumo_detalle_id_movimiento_salida_fkey" FOREIGN KEY ("id_movimiento_salida") REFERENCES "movimientos_stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_insumo_detalle" ADD CONSTRAINT "transferencias_insumo_detalle_id_movimiento_entrada_fkey" FOREIGN KEY ("id_movimiento_entrada") REFERENCES "movimientos_stock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

