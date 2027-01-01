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
        'name' => ['nombre', 'nombres', 'contacto', 'nombre y apellido', 'persona'], 'last_name' => ['apellido', 'apellidos'], 'interest' => ['interes', 'que le interesa', 'curso'], 'email' => ['correo', 'email', 'e mail', 'correo electronico'],
        'phone' => ['telefono', 'celular', 'whatsapp', 'telefono o whatsapp'], 'ruc' => ['ruc', 'dni', 'ruc o dni', 'documento'], 'size' => ['alumnos', 'cuantos alumnos', 'cantidad'], 'city' => ['ciudad'], 'plan' => ['plan'], 'amount' => ['monto', 'al mes', 'precio'], 'message' => ['mensaje', 'nota', 'comentario'],
    ];

    /** NexoSkill vende a instituciones: esa es la que le interesa. Una institución vende cursos: ahí es donde trabaja la persona. */
    private const array PLACES = ['institucion', 'empresa', 'colegio', 'empresa donde trabaja'];

    /**
     * @param  list<string>  $cells
     * @param  list<string>  $own  los datos propios de la institución: uno que se llama «Empresa» manda sobre el de la ficha
     * @return array<string, int>
     */
    public static function columns(array $cells, bool $platform, array $own = []): array
    {
        $titles = $platform ? [...self::TITLES, 'interest' => [...self::PLACES, ...self::TITLES['interest']]] : [...self::TITLES, 'company' => array_values(array_diff(self::PLACES, array_map(SheetReader::plain(...), $own)))];
        $found = [];
        foreach ($cells as $i => $cell) {
            foreach ($titles as $field => $names) {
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
     * @param  bool  $peru  ahí el documento es un RUC o un DNI; en otro país se guarda como venga
     * @return array{array{name: string, last_name: string|null, interest: string|null, company: string|null, email: string|null, phone: string|null, ruc: string|null, size: int|null, city: string|null, plan: string|null, amount: string|null, message: string|null}, string|null}
     */
    public static function lead(array $columns, array $cells, bool $platform, bool $peru = true): array
    {
        $cell = fn (string $field, int $max): ?string => mb_substr($cells[$columns[$field] ?? -1] ?? '', 0, $max) ?: null;
        $email = mb_strtolower($cell('email', 254) ?? '');
        $phone = $cell('phone', 40) ?? '';
        $ruc = $peru ? preg_replace('/\D/', '', $cell('ruc', 20) ?? '') : self::document($cell('ruc', 40) ?? '');
        $amount = str_replace(',', '', trim((string) preg_replace('/^S\/\.?/', '', $cell('amount', 20) ?? '')));
        $size = $cell('size', 9) ?? '';
        $lead = ['name' => $cell('name', 120) ?? '', 'last_name' => $cell('last_name', 120), 'interest' => $cell('interest', 160), 'company' => $cell('company', 160), 'email' => $email ?: null, 'phone' => $phone ?: null, 'ruc' => $ruc ?: null, 'size' => ctype_digit($size) && (int) $size > 0 ? (int) $size : null,
            'city' => $cell('city', 80), 'plan' => $platform ? $cell('plan', 60) : null, 'amount' => $amount ?: null, 'message' => $cell('message', 1000)];

        return [$lead, match (true) {
            $lead['name'] === '' => 'Falta el nombre.',
            $email === '' && $phone === '' => 'Falta un correo o un teléfono.',
            $email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) === false => "El correo «{$email}» no es válido.",
            $phone !== '' && preg_match('/^[0-9 +()-]{1,20}$/D', $phone) !== 1 => "El teléfono «{$phone}» no es válido.",
            $peru && $lead['ruc'] !== null && ! in_array(strlen($lead['ruc']), [8, 11], true) => 'El RUC lleva 11 números y el DNI, 8.',
            ! $peru && $lead['ruc'] !== null && preg_match(self::DOCUMENT, $lead['ruc']) !== 1 => 'El documento lleva de 4 a 20 letras o números.',
            $amount !== '' && preg_match('/^\d{1,7}(\.\d{1,2})?$/D', $amount) !== 1 => 'El monto no es un número.',
            default => null,
        }];
    }

    /** Un documento de cualquier país, sin espacios. */
    public const string DOCUMENT = '/^[0-9A-Z.-]{4,20}$/D';

    public static function document(string $written): string
    {
        return mb_strtoupper((string) preg_replace('/\s+/', '', $written));
    }

    /**
     * @param  list<array<string, mixed>>  $leads
     * @param  array<string, stdClass>  $stages
     * @param  array<string, string>  $own  los datos propios, por su id
     * @param  int|null  $total  cuántos hay de verdad: si no entran todos, la última fila lo dice
     */
    public static function write(string $path, array $leads, array $stages, bool $platform, array $own = [], ?int $total = null): void
    {
        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues(['Nombres', 'Apellidos', ...($platform ? ['Institución'] : ['Qué le interesa', 'Empresa']), 'Correo', 'Teléfono', 'Etapa', 'Responsable', ...($platform ? ['Tipo', 'Alumnos', 'Plan'] : []), 'Monto', 'Cierre esperado', 'Próximo paso', 'Fecha', 'Origen', 'Etiquetas', 'No contactar', 'Llegó', ...array_values($own)]));
        foreach ($leads as $l) {
            /** @var array{name: string, first_name: string, last_name: string|null, own: object, interest: string|null, company: string|null, email: string|null, phone: string|null, stage_id: string, owner: string|null, kind: string|null, size: int|null, plan: string|null, amount: string|null, close_on: string|null, next: array{title: string, on: string}|null, source: string, tags: list<string>, no_contact: bool, at: string} $l */
            $writer->addRow(Row::fromValues(array_map(self::safe(...), [$l['first_name'], $l['last_name'] ?? '', $l['interest'] ?? '', ...($platform ? [] : [$l['company'] ?? '']), $l['email'] ?? '', $l['phone'] ?? '', $stages[$l['stage_id']]->name ?? '', $l['owner'] ?? '',
                ...($platform ? [LeadBook::KINDS[$l['kind']] ?? '', $l['size'] ?? '', $l['plan'] ?? ''] : []), $l['amount'] === null ? '' : (float) $l['amount'], $l['close_on'] ?? '', $l['next']['title'] ?? '', $l['next']['on'] ?? '',
                LeadBook::SOURCES[$l['source']] ?? '', implode(', ', $l['tags']), $l['no_contact'] ? 'Sí' : '', substr($l['at'], 0, 10), ...array_map(fn (string $id): string => (string) ($l['own']->$id ?? ''), array_keys($own))])));
        }
        if ($total !== null && $total > count($leads)) {
            $writer->addRow(Row::fromValues(['Aquí van los primeros '.count($leads)." de $total. Filtra la lista y descarga lo que falta."]));
        }
        $writer->close();
    }

    /** Un texto que empieza con «=» no es una fórmula. */
    private static function safe(string|int|float $value): string|int|float
    {
        return is_string($value) && preg_match('/^[=+\-@\t\r]/', $value) === 1 ? "'$value" : $value;
    }
}
