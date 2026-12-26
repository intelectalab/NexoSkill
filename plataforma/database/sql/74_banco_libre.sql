-- Imágenes de bancos libres: de dónde vinieron, el enlace de su licencia, y las retiradas por un reclamo.
ALTER TABLE file_annotations
    ADD COLUMN origin VARCHAR(10) NULL CHECK (origin IN ('COMMONS','OPENVERSE','DRAWING')),
    ADD COLUMN license_url VARCHAR(200) NOT NULL DEFAULT '',
    ADD COLUMN withdrawn_at TIMESTAMPTZ NULL,
    ADD CONSTRAINT free_images_name_their_source CHECK (origin IS NULL OR origin = 'DRAWING' OR (source LIKE 'https://%' AND license IN ('PUBLIC','CC0','CC_BY','CC_BY_SA')));
