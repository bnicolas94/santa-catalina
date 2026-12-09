-- Dos datos necesarios para reseñas libres y reintentos seguros.
ALTER TABLE "voz_opiniones"
ADD COLUMN "modalidad" VARCHAR(20),
ADD COLUMN "envio_clave_hash" VARCHAR(64);

CREATE UNIQUE INDEX "voz_opiniones_envio_clave_hash_key" ON "voz_opiniones"("envio_clave_hash");
