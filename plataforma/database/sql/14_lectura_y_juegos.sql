-- Lectura, idiomas y juegos: 12 tipos más.
-- Corre como nexo_owner, dentro de una migración de Laravel.

UPDATE question_kinds SET has_builder = TRUE
 WHERE code IN ('reading','audio_single','dictation','audio_dialog','speak',
                'drag_classify','mark_words','crossword','wordsearch','memory_pairs','recall_cards','time_attack');

-- ----- UN JUEGO SE RESPONDE JUGADA POR JUGADA -----
-- El tablero vive aquí, no en el navegador: qué hay bajo cada carta solo lo sabe el servidor.
CREATE TABLE game_states (
    tenant_id UUID NOT NULL,
    submission_item_id UUID NOT NULL,
    turn INTEGER NOT NULL DEFAULT 0 CHECK (turn >= 0),   -- una jugada repetida por la red no cuenta dos veces
    state_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, submission_item_id),
    FOREIGN KEY (tenant_id, submission_item_id) REFERENCES submission_items (tenant_id, id) ON DELETE CASCADE
);
CALL app.rls_system('game_states');

-- ----- AUDIOS: de un archivo a la pregunta o a la respuesta que lo usa, para saber quién puede oírlo -----
CREATE INDEX ON question_versions (tenant_id, (prompt_json->'audio'->>'id')) WHERE prompt_json ? 'audio';
CREATE UNIQUE INDEX one_answer_per_recording ON submission_answers (tenant_id, (response_json->>'recording')) WHERE response_json ? 'recording';

-- La voz de un alumno no la ve el resto del personal ni en la lista de archivos: la entrega el servidor a sus docentes.
DROP POLICY f_sel ON files;
CREATE POLICY f_sel ON files FOR SELECT USING (tenant_id = app.tenant_id()
    AND (visibility = 'public' OR uploaded_by = app.user_id() OR app.is_system() OR (app.is_staff() AND purpose <> 'answer_recording')));
