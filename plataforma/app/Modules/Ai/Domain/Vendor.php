<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain;

use SensitiveParameter;

/** Con quién se crea: el del servidor o el de la cuenta de cada institución. Sus direcciones están en su clase: nadie las escribe. */
enum Vendor: string
{
    case Anthropic = 'anthropic';
    case OpenAi = 'openai';
    case DeepSeek = 'deepseek';

    /** El de la plataforma: `AI_PROVIDER`. */
    public static function server(): self
    {
        return self::from(config()->string('services.ai.provider'));
    }

    public function label(): string
    {
        return match ($this) {
            self::Anthropic => 'Anthropic', self::OpenAi => 'OpenAI', self::DeepSeek => 'DeepSeek',
        };
    }

    /** Cómo empiezan sus llaves. */
    public function begins(): string
    {
        return $this === self::Anthropic ? 'sk-ant-' : 'sk-';
    }

    /** La forma de su llave. Las tres empiezan con «sk-»: una de otro proveedor no pasa. */
    public function accepts(#[SensitiveParameter] string $key): bool
    {
        return preg_match(match ($this) {
            self::Anthropic => '/^sk-ant-[A-Za-z0-9_-]{16,}$/D',
            // Las de administración no escriben
            self::OpenAi => '/^sk-(?!ant-|admin-)[A-Za-z0-9_-]{20,}$/D',
            self::DeepSeek => '/^sk-[A-Za-z0-9]{20,}$/D',
        }, $key) === 1;
    }

    public function readsPdf(): bool
    {
        return $this !== self::DeepSeek;
    }

    /** Para escribir y, aparte, para comprobar. */
    public function model(string $task): string
    {
        return config()->string("services.ai.vendors.{$this->value}.".($task === 'CHECK' ? 'check_model' : 'model'));
    }

    /**
     * Dólares por millón: lo que entra, lo que sale y lo que entra repetido. De un modelo sin precio anotado se supone
     * el más caro: el tope del día nunca se queda corto.
     *
     * @return array{float, float, float}
     */
    public function price(string $model): array
    {
        /** @var array<string, array{0: float|int, 1: float|int, 2?: float|int}> $prices */
        $prices = config()->array("services.ai.vendors.{$this->value}.prices");
        // Contestan con el modelo y la fecha de su versión
        $known = $prices[$model] ?? $prices[(string) preg_replace('/-\d{4}-\d{2}-\d{2}$/D', '', $model)] ?? null;
        $in = $known[0] ?? max([0, ...array_column($prices, 0)]);

        return [(float) $in, (float) ($known[1] ?? max([0, ...array_column($prices, 1)])), (float) ($known[2] ?? $in)];
    }
}
