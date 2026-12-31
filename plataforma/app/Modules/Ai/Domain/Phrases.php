<?php

declare(strict_types=1);

namespace App\Modules\Ai\Domain;

use Illuminate\Support\Str;

/** Busca palabras y frases enteras en un texto, sin mirar tildes ni mayúsculas. «año» y «ano» siguen siendo dos palabras. */
final class Phrases
{
    public const int LONGEST = 80;

    /** Lo que sugiere que un alumno puede estar en problemas. Cada institución puede cambiarlas. */
    public const array RISK = [
        'quiero morir', 'quiero morirme', 'me quiero morir', 'no quiero vivir', 'no quiero seguir viviendo', 'ya no quiero vivir', 'quitarme la vida', 'acabar con mi vida', 'terminar con mi vida',
        'quiero matarme', 'me quiero matar', 'me voy a matar', 'suicidarme', 'me voy a suicidar', 'me quiero suicidar', 'hacerme daño', 'me hago daño', 'me lastimo', 'quiero lastimarme', 'me corto los brazos',
        'mejor sin mí', 'quiero desaparecer', 'me pegan', 'me pega', 'me golpea', 'me golpean', 'me amenaza', 'me amenazan', 'me maltrata', 'me maltratan', 'me acosa', 'me acosan', 'me hacen bullying',
        'me violaron', 'me violó', 'abusan de mí', 'abusaron de mí', 'abusó de mí', 'me toca sin permiso', 'me tocó sin permiso', 'tengo miedo de volver a mi casa', 'tengo miedo de ir al colegio',
        'voy a matar a', 'lo voy a matar', 'la voy a matar', 'voy a llevar un arma',
    ];

    /** @param iterable<string> $phrases */
    public static function in(string $text, iterable $phrases): bool
    {
        $text = self::plain($text);
        foreach ($phrases as $phrase) {
            $phrase = self::plain($phrase);
            if ($phrase !== '  ' && str_contains($text, $phrase)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Como las escribió alguien, una vez cada una. Lo que no tiene letras ni números no se puede buscar.
     *
     * @param  array<array-key, mixed>  $phrases
     * @return list<string>
     */
    public static function clean(array $phrases): array
    {
        $found = [];
        foreach ($phrases as $phrase) {
            $phrase = Str::squish(is_string($phrase) ? $phrase : '');
            $key = self::plain($phrase);
            trim($key) === '' || $found[$key] ??= $phrase;
        }

        return array_values($found);
    }

    /** Solo letras y números, separados por un espacio, y uno a cada lado: así se compara por palabra entera. */
    private static function plain(string $text): string
    {
        // Lo que no se ve y las marcas de negrita no parten una palabra
        $text = (string) preg_replace('/\p{Cf}|[*_~`]/u', '', mb_strtolower(mb_scrub($text)));
        // Primero la ñ, que es otra letra: al quitar las tildes se perdería
        $text = Str::ascii(str_replace(['ñ', "n\u{303}"], 'n0n', $text));

        return ' '.trim((string) preg_replace('/[^a-z0-9]+/', ' ', strtolower($text))).' ';
    }
}
