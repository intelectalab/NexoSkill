-- Los 17 tipos de una sola especialidad: salud, cálculo e ingeniería. Con ellos son 58.
-- Corre como nexo_owner, dentro de una migración de Laravel.

INSERT INTO question_kinds (code, name, grading, allowed_in_exam, has_builder) VALUES
 ('trace_mark','Tocar los latidos','SERVER',TRUE,TRUE),
 ('heart_sound','Escuchar el corazón','SERVER',TRUE,TRUE),
 ('trace_measure','Medir en el trazo','SERVER',TRUE,TRUE),
 ('fold_box','Armar la caja','SERVER',TRUE,TRUE),
 ('tangent','Recta tangente','SERVER',TRUE,TRUE),
 ('integral','Integral con constante','SYMPY',TRUE,TRUE),
 ('letter_formula','Fórmula con varias letras','SYMPY',TRUE,TRUE),
 ('split_quantity','Valor y unidad separados','SERVER',TRUE,TRUE),
 ('param_single','Opciones con errores típicos','SERVER',TRUE,TRUE),
 ('param_tf','Verdadero o falso con caso','SERVER',TRUE,TRUE),
 ('matrix','Matriz','SERVER',TRUE,TRUE),
 ('value_set','Raíces y números complejos','SERVER',TRUE,TRUE),
 ('interval','Intervalo','SERVER',TRUE,TRUE),
 ('diagram_draw','Dibujar el diagrama','SERVER',TRUE,TRUE),
 ('surface_3d','Superficie en 3D','SERVER',TRUE,TRUE),
 ('time_function','Escribir y graficar f(t)','SYMPY',TRUE,TRUE),
 ('satisfies','Función que cumple una ecuación','SYMPY',TRUE,TRUE);
