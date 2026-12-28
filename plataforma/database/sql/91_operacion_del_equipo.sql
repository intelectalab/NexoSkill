-- La operación del equipo: feriados en los plazos, ayuda que se edita, Ventas con sus pruebas y sus tickets, y desde
-- cuándo está cerrada cada institución.

-- ----- FERIADOS: ese día no se atiende y el reloj de los tickets no corre -----
CREATE TABLE support_holidays (
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    day DATE NOT NULL,
    name VARCHAR(80) NOT NULL CHECK (btrim(name) <> ''),
    PRIMARY KEY (tenant_id, day)
);
CALL app._base('support_holidays');
CREATE POLICY s_all ON support_holidays USING (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM')) WITH CHECK (tenant_id = app.tenant_id() AND app.role() IN ('COORDINATOR','SYSTEM'));
-- El plazo se calcula cuando alguien pregunta, sea quien sea
CREATE POLICY s_see ON support_holidays FOR SELECT USING (tenant_id = app.tenant_id());
CREATE TABLE platform_support_holidays (
    day DATE PRIMARY KEY,
    name VARCHAR(80) NOT NULL CHECK (btrim(name) <> '')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_support_holidays TO nexo_platform;
GRANT SELECT (day, name) ON platform_support_holidays TO nexo_app;                    -- al preguntar se calcula el plazo

-- ----- AYUDA: lo que más se pregunta, según quién es -----
CREATE TABLE platform_help (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roles TEXT[] NOT NULL CHECK (cardinality(roles) BETWEEN 1 AND 4 AND roles <@ ARRAY['STUDENT','TEACHER','PARENT','COORDINATOR']),
    position SMALLINT NOT NULL DEFAULT 0,
    title VARCHAR(160) NOT NULL CHECK (btrim(title) <> ''),
    body VARCHAR(4000) NOT NULL CHECK (btrim(body) <> ''),
    is_published BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by UUID NULL REFERENCES platform_admins (id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_help TO nexo_platform;
GRANT SELECT (id, roles, position, title, body, is_published) ON platform_help TO nexo_app;
INSERT INTO platform_help (roles, position, title, body) VALUES
    ('{STUDENT}', 1, '¿Dónde veo mis notas?', 'En «Mis notas». Entra a un curso para ver cada actividad y el comentario de tu docente.'),
    ('{STUDENT}', 2, 'No puedo abrir una actividad', 'Puede que todavía no empiece, que ya haya vencido o que primero tengas que terminar otra. El curso lo dice al lado de la actividad. Si no es eso, haz una consulta.'),
    ('{STUDENT}', 3, '¿Cuándo recibo mi certificado?', 'Cuando terminas el curso y cumples lo que pide. Aparece en «Mis certificados», y desde ahí lo descargas.'),
    ('{STUDENT}', 4, 'Olvidé mi contraseña', 'En el ingreso, elige «Olvidé mi contraseña» y te llega un correo. Si entras con un código en vez de un correo, pídele otra clave a tu institución.'),
    ('{STUDENT}', 5, 'Me llegan muchos correos', 'Toca tu nombre, arriba a la derecha, y ahí apagas los avisos por correo.'),
    ('{TEACHER}', 1, 'Mis alumnos no ven el curso', 'Revisa que el curso esté publicado y que ellos estén inscritos: las dos cosas se ven dentro del curso.'),
    ('{TEACHER}', 2, '¿Puedo traer preguntas que ya tengo?', 'Sí. En «Banco de preguntas» puedes traerlas desde Moodle, Excel o CSV.'),
    ('{TEACHER}', 3, '¿Dónde está lo que me falta calificar?', 'En «Por calificar», con las tareas y las respuestas abiertas de todos tus cursos.'),
    ('{TEACHER}', 4, 'No veo un botón que otros docentes sí tienen', 'Tu rol no lo permite. Un administrador de tu institución puede cambiarlo.'),
    ('{PARENT}', 1, 'No veo a mi hijo o hija', 'La institución tiene que confirmar que es de tu familia. Apenas lo hace, te llega un aviso.'),
    ('{PARENT}', 2, '¿Cómo justifico una falta?', 'En «Asistencia», toca la falta y escribe el motivo. El docente la acepta o no, y te avisa.'),
    ('{PARENT}', 3, '¿Cómo hablo con un docente?', 'En «Mensajes», con «Escribir». Puedes hablar con sus docentes y con la institución.'),
    ('{PARENT}', 4, 'Olvidé mi contraseña', 'En el ingreso, elige «Olvidé mi contraseña» y te llega un correo.'),
    ('{COORDINATOR}', 1, '¿Cómo agrego a muchos alumnos?', 'En «Alumnos», con «Cargar lista». Ahí mismo descargas la plantilla para llenarla en Excel.'),
    ('{COORDINATOR}', 2, 'Un administrador perdió su teléfono', 'Abre su ficha y quita el teléfono: al ingresar vincula otro. Si es el único administrador, haz una consulta y lo quitamos nosotros.'),
    ('{COORDINATOR}', 3, 'Quiero que un docente no pueda cambiar notas', 'En «Roles y permisos», desde el inicio, crea un rol sin ese permiso y dáselo en su ficha.'),
    ('{COORDINATOR}', 4, '¿Cómo cambio los colores y el logo?', 'En «Marca». Lo que cambias se ve en todas las pantallas de tu institución.');

-- ----- ROLES: Ventas da pruebas y atiende lo suyo; Soporte y Contenido escriben la ayuda -----
INSERT INTO platform_role_permissions (role_id, permission)
    SELECT r.id, p.permission FROM platform_roles r JOIN (VALUES ('Ventas', 'trials'), ('Ventas', 'support'), ('Soporte', 'help'), ('Contenido', 'help')) AS p (role, permission) ON p.role = r.name
    WHERE NOT r.is_owner ON CONFLICT DO NOTHING;

-- ----- BAJAS: sus datos se guardan 90 días desde ese día -----
ALTER TABLE tenants ADD COLUMN closed_on DATE NULL;
CREATE FUNCTION app.note_closing() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status = 'ACTIVE' THEN NEW.closed_on := NULL;
  ELSIF NEW.closed_on IS NULL THEN NEW.closed_on := (now() AT TIME ZONE 'America/Lima')::date;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER note_closing BEFORE INSERT OR UPDATE OF status ON tenants FOR EACH ROW EXECUTE FUNCTION app.note_closing();
CREATE POLICY owner_once_91 ON tenants TO nexo_owner USING (true) WITH CHECK (true);
UPDATE tenants SET closed_on = (now() AT TIME ZONE 'America/Lima')::date WHERE status <> 'ACTIVE';
DROP POLICY owner_once_91 ON tenants;

-- Lo que cuesta guardar un GB al mes, en dólares. Null: no se calcula
ALTER TABLE ai_credit_config ADD COLUMN storage_gb_usd NUMERIC(8,4) NULL CHECK (storage_gb_usd >= 0);
