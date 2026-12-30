<?php

declare(strict_types=1);

namespace App\Shared\Leads;

use App\Shared\Files\SheetReader;
use App\Shared\Files\UnreadableFile;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer;
use stdClass;

/** Los prospectos en un Excel: los que se traen y los que se descargan. */
final class LeadSheet
{
    /** Cómo puede llamarse cada columna, sin tildes ni mayúsculas. */
    private const array TITLES = [
        'name' => ['nombre', 'nombres', 'contacto', 'nombre y apellido', 'persona'], 'last_name' => ['apellido', 'apellidos'], 'interest' => ['institucion', 'empresa', 'colegio', 'interes', 'que le interesa', 'curso'], 'email' => ['correo', 'email', 'e mail', 'correo electronico'],
        'phone' => ['telefono', 'celular', 'whatsapp', 'telefono o whatsapp'], 'ruc' => ['ruc', 'dni', 'ruc o dni'], 'size' => ['alumnos', 'cuantos alumnos', 'cantidad'], 'city' => ['ciudad'], 'plan' => ['plan'], 'amount' => ['monto', 'al mes', 'precio'], 'message' => ['mensaje', 'nota', 'comentario'],
    ];

    /**
     * @param  list<string>  $cells
     * @return array<string, int>
     */
    public static function columns(array $cells): array
    {
        $found = [];
        foreach ($cells as $i => $cell) {
            foreach (self::TITLES as $field => $names) {
                if (! isset($found[$field]) && in_array(SheetReader::plain($cell), $names, true)) {
                    $found[$field] = $i;
                }
            }
        }

        return isset($found['name']) && (isset($found['email']) || isset($found['phone'])) ? $found : throw new UnreadableFile('La primera fila lleva los títulos. Hacen falta «Nombre» y «Correo» o «Teléfono».');
    }

    /**
     * @param  array<string, int>  $columns
     * @param  list<string>  $cells
     * @return array{array{name: string, last_name: string|null, interest: string|null, email: string|null, phone: string|null, ruc: string|null, size: int|null, city: string|null, plan: string|null, amount: string|null, message: string|null}, string|null}
     */
    public static function lead(array $columns, array $cells, bool $platform): array
    {
        $cell = fn (string $field, int $max): ?string => mb_substr($cells[$columns[$field] ?? -1] ?? '', 0, $max) ?: null;
        $email = mb_strtolower($cell('email', 254) ?? '');
        $phone = $cell('phone', 40) ?? '';
        $ruc = preg_replace('/\D/', '', $cell('ruc', 20) ?? '');
        $amount = str_replace(',', '', trim((string) preg_replace('/^S\/\.?/', '', $cell('amount', 20) ?? '')));
        $size = $cell('size', 9) ?? '';
        $lead = ['name' => $cell('name', 120) ?? '', 'last_name' => $cell('last_name', 120), 'interest' => $cell('interest', 160), 'email' => $email ?: null, 'phone' => $phone ?: null, 'ruc' => $ruc ?: null, 'size' => ctype_digit($size) && (int) $size > 0 ? (int) $size : null,
            'city' => $cell('city', 80), 'plan' => $platform ? $cell('plan', 60) : null, 'amount' => $amount ?: null, 'message' => $cell('message', 1000)];

        return [$lead, match (true) {
            $lead['name'] === '' => 'Falta el nombre.',
            $email === '' && $phone === '' => 'Falta un correo o un teléfono.',
            $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) === false => "El correo «{$email}» no es válido.",
            $phone !== '' && preg_match('/^[0-9 +()-]{1,20}$/D', $phone) !== 1 => "El teléfono «{$phone}» no es válido.",
            $lead['ruc'] !== null && ! in_array(strlen($lead['ruc']), [8, 11], true) => 'El RUC lleva 11 números y el DNI, 8.',
            $amount !== '' && preg_match('/^\d{1,7}(\.\d{1,2})?$/D', $amount) !== 1 => 'El monto no es un número.',
            default => null,
        }];
    }

    /**
     * @param  list<array<string, mixed>>  $leads
     * @param  array<string, stdClass>  $stages
     * @param  array<string, string>  $own  los datos propios, por su id
     */
    public static function write(string $path, array $leads, array $stages, bool $platform, array $own = []): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues([...($platform ? ['Nombre'] : ['Nombres', 'Apellidos']), $platform ? 'Institución' : 'Qué le interesa', 'Correo', 'Teléfono', 'Etapa', 'Responsable', ...($platform ? ['Tipo', 'Alumnos', 'Plan'] : []), 'Monto', 'Cierre esperado', 'Próximo paso', 'Fecha', 'Origen', 'Etiquetas', 'No contactar', 'Llegó', ...array_values($own)]));
        foreach ($leads as $l) {
            /** @var array{name: string, first_name: string, last_name: string|null, own: object, interest: string|null, email: string|null, phone: string|null, stage_id: string, owner: string|null, kind: string|null, size: int|null, plan: string|null, amount: string|null, close_on: string|null, next: array{title: string, on: string}|null, source: string, tags: list<string>, no_contact: bool, at: string} $l */
            $writer->addRow(Row::fromValues(array_map(self::safe(...), [...($platform ? [$l['name']] : [$l['first_name'], $l['last_name'] ?? '']), $l['interest'] ?? '', $l['email'] ?? '', $l['phone'] ?? '', $stages[$l['stage_id']]->name ?? '', $l['owner'] ?? '',
                ...($platform ? [LeadBook::KINDS[$l['kind']] ?? '', $l['size'] ?? '', $l['plan'] ?? ''] : []), $l['amount'] === null ? '' : (float) $l['amount'], $l['close_on'] ?? '', $l['next']['title'] ?? '', $l['next']['on'] ?? '',
                LeadBook::SOURCES[$l['source']] ?? '', implode(', ', $l['tags']), $l['no_contact'] ? 'Sí' : '', substr($l['at'], 0, 10), ...array_map(fn (string $id): string => (string) ($l['own']->$id ?? ''), array_keys($own))])));
        }
        $writer->close();
    }

    /** Un texto que empieza con «=» no es una fórmula. */
    private static function safe(string|int|float $value): string|int|float
    {
        return is_string($value) && preg_match('/^[=+\-@\t\r]/', $value) === 1 ? "'$value" : $value;
    }
}
