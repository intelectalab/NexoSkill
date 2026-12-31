-- Salir en la página pública e ir primero son del curso; el precio sigue siendo de su oferta.
-- Corre como nexo_owner, dentro de una migración de Laravel.

-- Un curso nuevo no sale afuera por su cuenta
ALTER TABLE courses
    ADD COLUMN is_public BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN is_featured BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE courses NO FORCE ROW LEVEL SECURITY;
ALTER TABLE course_offers NO FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings NO FORCE ROW LEVEL SECURITY;

-- Los que hoy salen siguen saliendo: donde se vende, lo que está a la venta para personas y lo gratuito que no se vende.
-- Uno oculto también se marca: al mostrarlo volvía a la página
UPDATE courses c SET is_public = TRUE
  FROM tenant_settings s
 WHERE s.tenant_id = c.tenant_id AND s.level <> 'KINDER'
   AND CASE WHEN jsonb_typeof(s.template_json->'off') = 'array' THEN NOT s.template_json->'off' @> '["sales"]' ELSE s.level IN ('ACADEMY', 'CENTER') END
   AND (EXISTS (SELECT 1 FROM course_offers o WHERE o.tenant_id = c.tenant_id AND o.course_id = c.id AND o.listed AND o.sells_to <> 'COMPANIES')
        OR (c.self_enroll AND NOT EXISTS (SELECT 1 FROM course_offers o WHERE o.tenant_id = c.tenant_id AND o.course_id = c.id AND o.listed)));

-- Desde aquí se lee la del curso; la de la oferta queda sin uso
UPDATE courses c SET is_featured = TRUE FROM course_offers o WHERE o.tenant_id = c.tenant_id AND o.course_id = c.id AND o.featured;

ALTER TABLE courses FORCE ROW LEVEL SECURITY;
ALTER TABLE course_offers FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;

CREATE INDEX public_courses ON courses (tenant_id) WHERE is_public;
