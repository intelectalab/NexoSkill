-- Un solo editor para todos los textos: lo que era texto simple ahora lleva marcas, imágenes y archivos, y necesita más sitio.
-- Corre como nexo_owner, dentro de una migración de Laravel. Nada de lo escrito cambia.
ALTER TABLE courses ALTER COLUMN summary TYPE VARCHAR(4000);
ALTER TABLE support_messages ALTER COLUMN body TYPE VARCHAR(5000);
ALTER TABLE family_messages ALTER COLUMN body TYPE VARCHAR(5000);
ALTER TABLE sales_settings ALTER COLUMN web_intro TYPE VARCHAR(10000);
ALTER TABLE sales_leads_notes ALTER COLUMN body TYPE VARCHAR(4000);
ALTER TABLE platform_leads_notes ALTER COLUMN body TYPE VARCHAR(4000);
