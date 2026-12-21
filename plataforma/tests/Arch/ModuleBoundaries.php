<?php

declare(strict_types=1);

namespace Tests\Arch;

use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

/** Un módulo usa a otro solo por Application\Contracts o Domain\Events. */
final class ModuleBoundaries
{
    /** @return list<string> una línea por cada uso prohibido */
    public static function violations(string $modulesPath): array
    {
        $found = [];

        /** @var SplFileInfo $file */
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($modulesPath, RecursiveDirectoryIterator::SKIP_DOTS)) as $file) {
            if ($file->getExtension() !== 'php') {
                continue;
            }

            $relative = str_replace('\\', '/', substr($file->getPathname(), strlen($modulesPath) + 1));
            $own = explode('/', $relative)[0];

            foreach (token_get_all((string) file_get_contents($file->getPathname())) as $token) {
                if (! is_array($token) || ! in_array($token[0], [T_NAME_QUALIFIED, T_NAME_FULLY_QUALIFIED], true)) {
                    continue;
                }

                $name = ltrim($token[1], '\\');

                // «use App\Modules\{A, B}» esconde el módulo: no se admite.
                if ($name === 'App\\Modules') {
                    $found[] = "$relative: importación agrupada de App\\Modules";
                } elseif (preg_match('/^App\\\\Modules\\\\(\w+)(?:\\\\(.*))?$/', $name, $m) === 1
                    && $m[1] !== $own
                    && preg_match('/^(Application\\\\Contracts|Domain\\\\Events)\\\\/', $m[2] ?? '') !== 1) {
                    $found[] = "$relative: usa $name";
                }
            }
        }

        return $found;
    }
}
