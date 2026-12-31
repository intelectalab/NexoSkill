<?php

declare(strict_types=1);

namespace App\Modules\Training\Application;

use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;

/**
 * El registro de capacitación en Excel: una hoja con quienes la terminaron y otra con quienes no aprobaron o no terminaron.
 *
 * @phpstan-import-type Employer from TrainingRecord
 * @phpstan-import-type Session from TrainingRecord
 */
final readonly class RecordSheet
{
    /** Lo que se marca con una X en el formato. */
    public const array KINDS = ['INDUCTION' => 'Inducción', 'TRAINING' => 'Capacitación', 'PRACTICE' => 'Entrenamiento', 'DRILL' => 'Simulacro de emergencia'];

    private const array RESULTS = ['PASSED' => 'Aprobó', 'FAILED' => 'No aprobó', 'REVIEW' => 'Por calificar', 'NOT_TAKEN' => 'No la rindió', 'NO_EXAM' => 'El curso no tiene evaluación', 'UNKNOWN' => ''];

    /** @param array{employer: Employer, sessions: list<Session>, ...} $record */
    public function write(string $path, array $record, string $kind): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->getCurrentSheet()->setName('Registro');
        $employer = $record['employer'];
        foreach ([['Registro de inducción, capacitación, entrenamiento y simulacros de emergencia'], ['Razón social', $employer['name']], ['RUC', $employer['tax_id']], ['Domicilio', $employer['address']], ['Actividad económica', $employer['activity']], ['N.º de trabajadores en el centro laboral', ''], []] as $line) {
            self::row($writer, $line);
        }
        self::row($writer, ['Tipo', 'Tema', 'Capacitador o entrenador', 'N.º de horas', 'Fecha', 'Hora', 'Apellidos y nombres', 'N.º de documento', 'Área', 'Evaluación', 'Resultado', 'Vale hasta', 'Renovación', 'Firma', 'Observaciones']);
        foreach ($record['sessions'] as $s) {
            foreach ($s['attendees'] as $a) {
                self::row($writer, [$kind, $s['title'], implode(', ', $s['trainers']), $s['hours'], $a['date'], $a['time'], "{$a['last_name']}, {$a['first_name']}", $a['document'], $a['area'], $a['grade'], self::RESULTS[$a['result']],
                    $a['valid_until'], ['SOON' => 'Le toca renovar', 'EXPIRED' => 'Vencida'][$a['renewal'] ?? ''] ?? '', '', '']);
            }
        }
        self::row($writer, []);
        foreach (['Responsable del registro', 'Nombre', 'Cargo', 'Fecha', 'Firma'] as $label) {
            self::row($writer, [$label]);
        }

        $writer->addNewSheetAndMakeItCurrent()->setName('No aprobaron o no terminaron');
        self::row($writer, ['Tema', 'Apellidos y nombres', 'N.º de documento', 'Área', 'Evaluación', 'Resultado', 'Avance (%)', 'Terminó', 'Fecha límite']);
        foreach ($record['sessions'] as $s) {
            foreach ([...array_filter($s['attendees'], fn (array $a): bool => $a['result'] === 'FAILED'), ...$s['missing']] as $m) {
                self::row($writer, [$s['title'], "{$m['last_name']}, {$m['first_name']}", $m['document'], $m['area'], $m['grade'], self::RESULTS[$m['result']], $m['percent'] ?? 100, $m['date'] ?? 'No', $m['due_on'] ?? '']);
            }
        }
        $writer->close();
    }

    /** @param list<string|int|null> $cells */
    private static function row(Writer $writer, array $cells): void
    {
        // Un texto que empieza con «=» no es una fórmula: OpenSpout lo tomaría por una
        $writer->addRow(Row::fromValues(array_map(fn (string|int|null $v): string|int => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) === 1 ? "'$v" : $v ?? '', $cells)));
    }
}
