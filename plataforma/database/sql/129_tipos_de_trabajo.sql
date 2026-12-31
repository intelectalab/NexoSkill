-- Seis tipos para el trabajo de cualquier rubro. Con ellos son 64, y ningún plan los bloquea.
-- Corre como nexo_owner, dentro de una migración de Laravel.

INSERT INTO question_kinds (code, name, grading, allowed_in_exam, has_builder) VALUES
 ('unit_calc','Cálculo con unidades','SERVER',TRUE,TRUE),
 ('compare_docs','Cotejar dos documentos','SERVER',TRUE,TRUE),
 ('critical_order','Procedimiento con paso crítico','SERVER',TRUE,TRUE),
 ('priority_order','Ordenar por prioridad','SERVER',TRUE,TRUE),
 ('range_check','Comparar con un rango','SERVER',TRUE,TRUE),
 ('label_image','Rotular un diagrama','SERVER',TRUE,TRUE);
