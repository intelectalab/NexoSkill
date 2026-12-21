-- Los 40 tipos de actividad del alcance. «Encuentra en la imagen» y «Tocar el dibujo» comparten contrato: son 39 códigos.
-- has_builder pasa a TRUE en el paquete que hace el formulario de cada tipo (S06 a S09).
-- Corre como nexo_owner, dentro de una migración de Laravel.

INSERT INTO question_kinds (code, name, grading, allowed_in_exam) VALUES
 -- Para cualquier curso
 ('single','Opción múltiple','SERVER',true),
 ('tf','Verdadero o falso','SERVER',true),
 ('multi','Varias respuestas','SERVER',true),
 ('match','Relacionar','SERVER',true),
 ('order','Ordenar','SERVER',true),
 ('drag_words','Completar espacios','SERVER',true),
 ('essay','Respuesta abierta','TEACHER',true),
 ('numeric','Respuesta numérica','SERVER',true),
 ('short_text','Respuesta corta','SERVER',true),
 -- Lectura e idiomas
 ('reading','Lectura con preguntas','SERVER',true),
 ('audio_single','Escuchar y elegir','SERVER',true),
 ('dictation','Dictado','SERVER',true),
 ('audio_dialog','Conversación','SERVER',true),
 ('speak','Hablar','TEACHER',false),
 -- Juegos
 ('drag_classify','Clasificar','SERVER',true),
 ('mark_words','Marcar palabras','SERVER',true),
 ('crossword','Crucigrama','SERVER',true),
 ('wordsearch','Sopa de letras','SERVER',true),
 ('memory_pairs','Memoria','SERVER',false),
 ('recall_cards','Tarjetas que vuelven','SERVER',false),
 ('time_attack','Contrarreloj','SERVER',false),
 -- Explorar y decidir
 ('branched_story','Decisiones con consecuencias','SERVER',false),
 ('paused_scene','Escena con pausas','SERVER',false),
 ('compare_slider','Antes y después','SERVER',true),
 ('timeline','Línea del tiempo','SERVER',true),
 ('build_chart','Armar el gráfico','SERVER',true),
 ('hotspot','Tocar el dibujo','SERVER',true),
 ('branched_clinical','Caso clínico','SERVER',true),
 ('slider_lab','Escalera segura','SERVER',true),
 -- Matemática y ciencias
 ('symbolic','Fórmula equivalente','SYMPY',true),
 ('stepwise','Paso a paso','SYMPY',true),
 ('balance','Balanza','SERVER',true),
 ('paint_parts','Pintar partes','SERVER',true),
 ('curve_drag','Mover una curva','SERVER',true),
 ('quantity','Número con unidad','SERVER',true),
 ('multi_stage','Problema por etapas','SERVER',true),
 ('match_chart','Relacionar con gráficos','SERVER',true),
 ('worked_solution','Desarrollo paso a paso','TEACHER',true),
 ('multi_part','Problema con incisos','SYMPY',true);
