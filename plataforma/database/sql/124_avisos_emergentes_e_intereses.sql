-- Los avisos emergentes, aparte de los anuncios, y qué dato propio dice lo que a cada quien le interesa estudiar.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- ----- INTERESES -----
-- Con sus opciones se recomiendan cursos. Uno por institución para sus personas y otro para sus interesados
ALTER TABLE own_fields
    ADD COLUMN recommends BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT own_fields_recommends_choice CHECK (NOT recommends OR kind = 'CHOICE');
CREATE UNIQUE INDEX own_fields_one_recommends ON own_fields (tenant_id, about) WHERE recommends;

-- Quien elige «Ciencias» quiere cursos de estas categorías. Una opción sin ninguna no recomienda nada
CREATE TABLE own_choice_categories (
    tenant_id UUID NOT NULL,
    field_id UUID NOT NULL,
    choice VARCHAR(80) NOT NULL CHECK (btrim(choice) <> ''),
    category_id UUID NOT NULL,
    PRIMARY KEY (tenant_id, field_id, choice, category_id),
    FOREIGN KEY (tenant_id, field_id) REFERENCES own_fields (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX ON own_choice_categories (tenant_id, category_id);
CALL app.rls_tenant('own_choice_categories');

-- ----- AVISOS EMERGENTES -----
-- Promoción encima de cualquier pantalla. No confirma lectura ni guarda quién lo vio: eso lo recuerda el navegador
CREATE TABLE popups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
    is_on BOOLEAN NOT NULL DEFAULT TRUE,
    -- Qué muestra. Nunca HTML: el texto lleva las mismas marcas que un anuncio
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('IMAGE','IMAGE_TEXT','VIDEO')),
    body VARCHAR(4000) NULL,
    image_id UUID NULL,
    image_alt VARCHAR(300) NULL,
    image_to VARCHAR(500) NULL CHECK (image_to ~ '^(/([^/\\[:space:]][^\\[:space:]]*)?|https?://[^\\[:space:]]+)$'),
    video_url VARCHAR(500) NULL CHECK (video_url LIKE 'https://%'),
    -- Su botón: una pantalla de la plataforma o una página web
    goes_to VARCHAR(500) NULL CHECK (goes_to ~ '^(/([^/\\[:space:]][^\\[:space:]]*)?|https?://[^\\[:space:]]+)$'),
    goes_text VARCHAR(40) NULL CHECK (btrim(goes_text) <> ''),
    new_tab BOOLEAN NOT NULL DEFAULT FALSE,
    -- Dónde se pone y cómo se ve
    position VARCHAR(13) NOT NULL CHECK (position IN ('CENTER','TOP_LEFT','TOP_RIGHT','BOTTOM_LEFT','BOTTOM_RIGHT','TOP_CENTER','BOTTOM_CENTER','MIDDLE_LEFT','MIDDLE_RIGHT','BAR_TOP','BAR_BOTTOM')),
    size VARCHAR(6) NOT NULL DEFAULT 'MEDIUM' CHECK (size IN ('SMALL','MEDIUM','LARGE')),
    style VARCHAR(5) NOT NULL DEFAULT 'LIGHT' CHECK (style IN ('LIGHT','DARK','BRAND')),
    backdrop BOOLEAN NOT NULL DEFAULT FALSE,
    queue VARCHAR(8) NOT NULL DEFAULT 'TOGETHER' CHECK (queue IN ('TOGETHER','AFTER')),
    -- Cuándo sale: a los tantos segundos, al bajar tanto por ciento o al intentar salir
    trigger_on VARCHAR(6) NOT NULL DEFAULT 'LOAD' CHECK (trigger_on IN ('LOAD','SCROLL','LEAVE')),
    trigger_at SMALLINT NOT NULL DEFAULT 0 CHECK (trigger_at BETWEEN 0 AND 600),
    frequency VARCHAR(7) NOT NULL DEFAULT 'SESSION' CHECK (frequency IN ('ALWAYS','SESSION','DAYS','ONCE')),
    every_days SMALLINT NULL CHECK (every_days BETWEEN 1 AND 365),
    starts_at TIMESTAMPTZ NULL,
    ends_at TIMESTAMPTZ NULL,
    priority SMALLINT NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 100),
    -- A quién y en qué pantallas. Vacío: en todas
    pages_json JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(pages_json) = 'array'),
    audience VARCHAR(8) NOT NULL DEFAULT 'SIGNED' CHECK (audience IN ('ALL','SIGNED','VISITORS')),
    course_id UUID NULL,          -- solo dentro de este curso
    category_id UUID NULL,        -- quien lleva algún curso de esta categoría
    interest VARCHAR(80) NULL,    -- quien eligió esto en el dato que recomienda
    target_course_id UUID NULL,   -- quien está en este curso, o quien no
    target_in BOOLEAN NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (kind <> 'IMAGE' OR (image_id IS NOT NULL AND image_alt IS NOT NULL AND btrim(image_alt) <> '')),
    CHECK ((kind = 'VIDEO') = (video_url IS NOT NULL)),
    CHECK ((goes_to IS NULL) = (goes_text IS NULL)),
    CHECK ((frequency = 'DAYS') = (every_days IS NOT NULL)),
    CHECK (trigger_on <> 'SCROLL' OR trigger_at BETWEEN 1 AND 100),
    CHECK (ends_at > starts_at),
    CHECK ((target_course_id IS NULL) = (target_in IS NULL)),
    -- De quien no ingresó no se sabe nada
    CONSTRAINT popups_known_people CHECK (audience = 'SIGNED' OR num_nonnulls(course_id, category_id, interest, target_course_id) = 0),
    FOREIGN KEY (tenant_id, image_id) REFERENCES files (tenant_id, id),
    FOREIGN KEY (tenant_id, course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, target_course_id) REFERENCES courses (tenant_id, id) ON DELETE CASCADE,
    -- Sin su categoría saldría a todos: la que tiene avisos no se elimina
    CONSTRAINT popups_category_fkey FOREIGN KEY (tenant_id, category_id) REFERENCES course_categories (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);
CREATE INDEX ON popups (tenant_id, priority DESC, created_at DESC) WHERE is_on;
CREATE INDEX ON popups (tenant_id, course_id) WHERE course_id IS NOT NULL;
CREATE INDEX ON popups (tenant_id, target_course_id) WHERE target_course_id IS NOT NULL;
CREATE INDEX ON popups (tenant_id, category_id) WHERE category_id IS NOT NULL;
-- A quién va dirigido cada uno es de la institución: a los demás el servidor les da solo los suyos
CALL app.rls_staff('popups');

-- Cuántos pueden verse a la vez. 0: sin límite
ALTER TABLE tenant_settings ADD COLUMN popups_most SMALLINT NOT NULL DEFAULT 3 CHECK (popups_most BETWEEN 0 AND 10);
