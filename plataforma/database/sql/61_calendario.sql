-- El calendario: indicaciones, recordatorios y lo que se repite cada semana en un evento, y el enlace secreto
-- con el que cada quien ve lo suyo en Google, Outlook o Apple.

ALTER TABLE calendar_events
    ADD COLUMN kind VARCHAR(8) NOT NULL DEFAULT 'EVENT' CHECK (kind IN ('EVENT','REMINDER')),
    ADD COLUMN note VARCHAR(4000) NULL,
    -- Los de una misma repetición, para quitarlos juntos
    ADD COLUMN series_id UUID NULL,
    ADD COLUMN reminded_at TIMESTAMPTZ NULL,
    -- Un recordatorio es de quien lo puso
    ADD CONSTRAINT calendar_events_reminder_check CHECK (kind = 'EVENT' OR audience = 'PERSONAL');
CREATE INDEX ON calendar_events (tenant_id, series_id) WHERE series_id IS NOT NULL;
CREATE INDEX ON calendar_events (tenant_id, starts_at) WHERE kind = 'REMINDER' AND reminded_at IS NULL;
-- Quien avisa los recordatorios los lee y los marca; nadie más llega a los de otra persona
CREATE POLICY e_remind ON calendar_events FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_system() AND kind = 'REMINDER');
CREATE POLICY e_reminded ON calendar_events FOR UPDATE USING (tenant_id = app.tenant_id() AND app.is_system() AND kind = 'REMINDER')
    WITH CHECK (tenant_id = app.tenant_id() AND app.is_system() AND kind = 'REMINDER');

CREATE TABLE calendar_links (
    tenant_id UUID NOT NULL REFERENCES tenants (id),
    user_id UUID NOT NULL,
    -- Con la huella se busca; cifrado, para que su dueño lo vuelva a copiar
    token_hash CHAR(64) NOT NULL UNIQUE,
    token_encrypted TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);
CALL app._base('calendar_links');
CREATE POLICY l_own ON calendar_links USING (tenant_id = app.tenant_id() AND user_id = app.user_id())
    WITH CHECK (tenant_id = app.tenant_id() AND user_id = app.user_id());
CREATE POLICY l_find ON calendar_links FOR SELECT USING (tenant_id = app.tenant_id() AND app.is_system());
