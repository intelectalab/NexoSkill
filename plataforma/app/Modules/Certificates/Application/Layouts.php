<?php

declare(strict_types=1);

namespace App\Modules\Certificates\Application;

use App\Modules\Questions\Application\Contracts\ImageUse;
use App\Modules\Questions\Application\Contracts\Scenes;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** La hoja libre de un certificado: una lámina con los datos de la persona, el curso y quien firma. */
final readonly class Layouts implements ImageUse
{
    /** Lo que cambia con cada certificado, o sale de su plantilla. */
    private const array FIELDS = ['title', 'grants', 'student', 'body', 'course', 'facts', 'signer', 'role', 'logo', 'qr', 'code'];

    /** Sin esto no dice a quién ni se puede comprobar. El curso puede venir ya impreso en el diseño. */
    private const array ALWAYS = ['student' => 'el nombre de la persona', 'qr' => 'el código QR', 'code' => 'el código escrito'];

    public function __construct(private Scenes $scenes, private TenantContext $context) {}

    /**
     * @param  array<array-key, mixed>|null  $layout
     * @return string|null null: el diseño de siempre
     */
    public function clean(?array $layout): ?string
    {
        if ($layout === null) {
            return null;
        }
        $clean = $this->scenes->clean($layout, 'layout', self::FIELDS);
        /** @var list<array<string, mixed>> $elements */
        $elements = $clean['elements'];
        $missing = array_diff_key(self::ALWAYS, array_flip(array_filter(array_column($elements, 'field'))));
        if ($missing !== []) {
            throw ValidationException::withMessages(['layout.elements' => 'Falta '.implode(', ', $missing).'. Agrégalo desde «Datos».']);
        }

        return json_encode($clean, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }

    /** @return array<string, mixed>|null con sus fotos, para quien está en la sesión */
    public function shown(?string $json): ?array
    {
        return $json === null ? null : $this->scenes->linked([self::read($json)])[0];
    }

    /** @return array<string, mixed>|null con sus fotos, para cualquiera que tenga el código */
    public function open(?string $json, string $code): ?array
    {
        if ($json === null) {
            return null;
        }
        $layout = $this->scenes->linked(['hoja' => self::read($json)], open: true)['hoja'];
        array_walk_recursive($layout, function (mixed &$value, int|string $key) use ($code): void {
            if ($key === 'url' && is_string($value)) {
                $value = str_replace('/api/v1/web/pictures/', "/api/v1/certificates/$code/pictures/", $value);
            }
        });

        return $layout;
    }

    /** Si ese certificado lleva esa foto: solo entonces se le entrega a quien no tiene cuenta. */
    public function shows(string $code, string $picture): bool
    {
        return DB::table('certificates')->where('code', mb_strtoupper($code))->whereRaw('layout_json::text like ?', ["%\"$picture\"%"])->exists();
    }

    public function where(string $imageId): ?string
    {
        return $this->context->elevate(fn (): bool => DB::table('certificate_templates')->whereRaw('layout_json::text like ?', ["%$imageId%"])->exists()
            || DB::table('certificates')->whereRaw('layout_json::text like ?', ["%$imageId%"])->exists()) ? 'un certificado' : null;
    }

    /**
     * La hoja que llegó de otra institución, sin las imágenes que aquí no están.
     *
     * @return array{string, int} la hoja, y cuántas se quitaron
     */
    public function carried(string $json): array
    {
        $layout = self::read($json);
        // La que no está en la biblioteca vuelve sin enlace
        $seen = $this->scenes->linked(['hoja' => $layout], open: true)['hoja'];
        $lost = fn (mixed $part): bool => is_array($part) && is_array($part['image'] ?? null) && ($part['image']['url'] ?? null) === null;
        /** @var list<array<string, mixed>> $elements */
        $elements = $layout['elements'] ?? [];
        $kept = array_values(array_filter($elements, fn (int $i): bool => ! $lost($seen['elements'][$i] ?? null), ARRAY_FILTER_USE_KEY));
        $count = count($elements) - count($kept);
        if ($lost($seen)) {
            $layout['image'] = null;
            $count++;
        }

        return [json_encode([...$layout, 'elements' => $kept], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), $count];
    }

    /** @return array<string, mixed> */
    private static function read(string $json): array
    {
        /** @var array<string, mixed> */
        return json_decode($json, true, flags: JSON_THROW_ON_ERROR);
    }
}
