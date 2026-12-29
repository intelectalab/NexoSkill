-- El nombre corto de un curso y los anuncios que se ponen delante al entrar.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- NULL: no lleva. Distingue dos cursos que se llaman igual
ALTER TABLE courses ADD COLUMN short_name VARCHAR(30) NULL CHECK (short_name = btrim(short_name) AND short_name <> '');
CREATE UNIQUE INDEX one_short_name_per_course ON courses (tenant_id, lower(short_name)) WHERE short_name IS NOT NULL;

ALTER TABLE announcements ADD COLUMN popup BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX ON announcements (tenant_id, publish_at DESC) WHERE popup;

-- Quién cerró la ventana de un anuncio. No es confirmar que lo leyó: eso está en announcement_acks y solo lo hace la familia
CREATE TABLE announcement_closed (
    tenant_id UUID NOT NULL,
    announcement_id UUID NOT NULL,
    user_id UUID NOT NULL,
    closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, announcement_id, user_id),
    FOREIGN KEY (tenant_id, announcement_id) REFERENCES announcements (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('announcement_closed');
CREATE POLICY c_sel ON announcement_closed FOR SELECT USING (tenant_id = app.tenant_id() AND user_id = app.user_id());
CREATE POLICY c_ins ON announcement_closed FOR INSERT WITH CHECK (tenant_id = app.tenant_id() AND user_id = app.user_id());
REVOKE UPDATE, DELETE ON announcement_closed FROM nexo_app;
