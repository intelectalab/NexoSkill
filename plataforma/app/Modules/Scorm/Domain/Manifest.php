<?php

declare(strict_types=1);

namespace App\Modules\Scorm\Domain;

use DOMDocument;
use DOMElement;
use DOMXPath;

/** Lo que dice imsmanifest.xml: qué versión es y con qué archivo empieza. */
final readonly class Manifest
{
    private function __construct(public string $version, public string $entry, public ?string $title, public int $lessons, public ?float $mastery, public ?string $launchData) {}

    /** @throws BadPackage */
    public static function read(string $xml): self
    {
        $dom = new DOMDocument;
        // Sin entidades propias no hay forma de leer archivos del servidor ni de agotar la memoria
        if (stripos($xml, '<!DOCTYPE') !== false || ! @$dom->loadXML($xml, LIBXML_NONET | LIBXML_COMPACT) || $dom->documentElement === null) {
            throw new BadPackage('Su archivo imsmanifest.xml está dañado. Vuelve a exportar el paquete desde tu programa.');
        }
        $xpath = new DOMXPath($dom);
        $resources = [];
        foreach (self::all($xpath, '//*[local-name()="resource"]') as $r) {
            $resources[$r->getAttribute('identifier')] = $r;
        }

        $default = self::all($xpath, '//*[local-name()="organizations"]')[0] ?? null;
        $organizations = self::all($xpath, '//*[local-name()="organization"]');
        $organization = array_find($organizations, fn (DOMElement $o): bool => $o->getAttribute('identifier') === $default?->getAttribute('default')) ?? $organizations[0] ?? null;
        $items = $organization === null ? [] : array_values(array_filter(self::all($xpath, './/*[local-name()="item"]', $organization),
            fn (DOMElement $i): bool => isset($resources[$i->getAttribute('identifierref')])));
        $lessons = array_values(array_filter($items, fn (DOMElement $i): bool => self::isSco($resources[$i->getAttribute('identifierref')])));
        $first = $lessons[0] ?? $items[0] ?? null;
        $resource = $first !== null ? $resources[$first->getAttribute('identifierref')]
            : array_find($resources, self::isSco(...)) ?? array_find($resources, fn (DOMElement $r): bool => $r->getAttribute('href') !== '');
        if ($resource === null || $resource->getAttribute('href') === '') {
            throw new BadPackage('No dice con qué archivo empieza. Vuelve a exportarlo como SCORM desde tu programa.');
        }

        $base = '';
        for ($at = $resource; $at instanceof DOMElement; $at = $at->parentNode) {
            $base = $at->getAttributeNS('http://www.w3.org/XML/1998/namespace', 'base').$base;
        }
        $parameters = ltrim((string) $first?->getAttribute('parameters'), '?&');
        $entry = ltrim(str_replace('\\', '/', $base.$resource->getAttribute('href')), '/');
        if ($parameters !== '') {
            $entry .= str_starts_with($parameters, '#') ? $parameters : (str_contains($entry, '?') ? '&' : '?').$parameters;
        }
        if (strlen($entry) > 700 || str_contains(rawurldecode($entry), '..') || preg_match('#^[a-z][a-z0-9+.-]*:#i', $entry) === 1) {
            throw new BadPackage('Empieza en una dirección que no está dentro del paquete.');
        }

        $version = self::version($xpath, $xml);
        $title = $organization === null ? '' : trim(self::all($xpath, './*[local-name()="title"]', $organization)[0]->textContent ?? '');

        return new self($version, $entry, $title === '' ? null : mb_substr($title, 0, 200), max(1, count($lessons)),
            $first === null ? null : self::mastery($xpath, $first, $version), self::launchData($xpath, $first));
    }

    /** La ruta del archivo con que empieza, sin parámetros. */
    public function file(): string
    {
        return rawurldecode((string) preg_replace('/[?#].*$/s', '', $this->entry));
    }

    private static function version(DOMXPath $xpath, string $xml): string
    {
        $said = trim(self::all($xpath, '//*[local-name()="schemaversion"]')[0]->textContent ?? '');

        return match (true) {
            $said === '1.2' => '1.2',
            str_contains($said, '2004') || str_contains($said, '1.3') || str_contains($xml, 'adlcp_v1p3') => '2004',
            default => '1.2',
        };
    }

    private static function mastery(DOMXPath $xpath, DOMElement $item, string $version): ?float
    {
        if ($version === '1.2') {
            $said = trim(self::all($xpath, './*[local-name()="masteryscore"]', $item)[0]->textContent ?? '');

            return is_numeric($said) && $said >= 0 && $said <= 100 ? (float) $said : null;
        }
        $goal = self::all($xpath, './/*[local-name()="primaryObjective"][@satisfiedByMeasure="true"]/*[local-name()="minNormalizedMeasure"]', $item)[0] ?? null;
        $said = trim($goal->textContent ?? '');

        return is_numeric($said) && $said >= 0 && $said <= 1 ? round((float) $said * 100, 2) : null;
    }

    private static function launchData(DOMXPath $xpath, ?DOMElement $item): ?string
    {
        $said = $item === null ? '' : trim(self::all($xpath, './*[translate(local-name(), "LMS", "lms")="datafromlms"]', $item)[0]->textContent ?? '');

        return $said === '' ? null : mb_substr($said, 0, 4000);
    }

    private static function isSco(DOMElement $resource): bool
    {
        foreach ($resource->attributes as $attribute) {
            // «scormtype» en 1.2, «scormType» en 2004
            if (strtolower((string) $attribute->localName) === 'scormtype') {
                return strtolower((string) $attribute->nodeValue) === 'sco' && $resource->getAttribute('href') !== '';
            }
        }

        return false;
    }

    /** @return list<DOMElement> */
    private static function all(DOMXPath $xpath, string $query, ?DOMElement $in = null): array
    {
        return array_values(array_filter(iterator_to_array($xpath->query($query, $in) ?: []), fn (mixed $n): bool => $n instanceof DOMElement));
    }
}
