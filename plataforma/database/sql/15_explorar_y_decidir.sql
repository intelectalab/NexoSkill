-- Explorar y decidir: 9 tipos más y la biblioteca de imágenes.
-- Corre como nexo_owner, dentro de una migración de Laravel.

UPDATE question_kinds SET has_builder = TRUE
 WHERE code IN ('branched_story','paused_scene','compare_slider','timeline','build_chart','hotspot','branched_clinical','slider_lab');

-- «Tocar el dibujo» dice qué buscar; aquí hay que descubrirlo. Se corrigen distinto, así que son dos tipos.
INSERT INTO question_kinds (code, name, grading, allowed_in_exam, has_builder) VALUES
 ('find_image','Encuentra en la imagen','SERVER',TRUE,TRUE);

-- ----- BIBLIOTECA DE IMÁGENES -----
-- Sin autor, licencia y fuente no hay fila, y sin fila ninguna pregunta puede usar la imagen.
ALTER TABLE file_annotations
    ALTER COLUMN alt_text DROP DEFAULT,
    ADD CHECK (btrim(alt_text) <> ''),
    DROP COLUMN license_note,
    ADD COLUMN author VARCHAR(200) NOT NULL CHECK (btrim(author) <> ''),
    -- Solo licencias que permiten usarla en una plataforma de pago: ni «NC» ni «ND»
    ADD COLUMN license VARCHAR(10) NOT NULL CHECK (license IN ('OWN','PERMISSION','PUBLIC','CC0','CC_BY','CC_BY_SA')),
    ADD COLUMN source VARCHAR(500) NOT NULL CHECK (btrim(source) <> ''),
    ADD COLUMN ratio NUMERIC(7,3) NOT NULL CHECK (ratio > 0),          -- ancho entre alto: la página le guarda el sitio antes de que cargue
    ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX ON file_annotations (tenant_id, created_at DESC, file_id);
