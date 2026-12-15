ALTER TABLE "ordenes_compra_detalles"
    ADD COLUMN "cantidad_bultos" DOUBLE PRECISION,
    ADD COLUMN "unidades_por_bulto" DOUBLE PRECISION;

ALTER TABLE "ordenes_compra_detalles"
    ADD CONSTRAINT "ordenes_compra_detalles_bultos_validos_check"
    CHECK (
        ("cantidad_bultos" IS NULL AND "unidades_por_bulto" IS NULL)
        OR
        (
            "cantidad_bultos" IS NOT NULL
            AND "unidades_por_bulto" IS NOT NULL
            AND "cantidad_bultos" > 0
            AND "unidades_por_bulto" > 0
        )
    );
