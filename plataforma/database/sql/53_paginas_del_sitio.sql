-- Las páginas del sitio de ventas: qué tipo de institución escribe y desde qué página.
-- Corre como nexo_owner, dentro de una migración de Laravel.
ALTER TABLE platform_leads
    ADD COLUMN kind VARCHAR(8) NULL CHECK (kind IN ('company', 'higher', 'academy', 'center', 'school', 'kinder')),
    ADD COLUMN origin VARCHAR(8) NULL CHECK (origin IN ('DEMO', 'CONTACT', 'TRIAL', 'TEACHER'));   -- null: la agregó el equipo
