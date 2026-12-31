<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\PublicCourses;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Sales\Domain\WebBody;
use App\Modules\Tenancy\Application\Contracts\Features;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** La página pública de una institución: su borrador, lo publicado y las versiones para volver. */
final readonly class WebPages
{
    private const int KEPT = 20;

    public function __construct(private TenantContext $context, private Features $features, private AuditTrail $audit, private StudentDirectory $people, private PublicCourses $courses) {}

    /** @return array<string, mixed>|null lo publicado, si la página está encendida */
    public function live(): ?array
    {
        if (! $this->features->showsWeb()) {
            return null;
        }
        $body = $this->last();

        return $body === null ? null : WebBody::visible($body, $sells = $this->features->sells(), $sells || $this->courses->onWeb() !== []);
    }

    /** @return array<string, mixed>|null lo último publicado, esté encendida o no: apagarla no esconde sus avisos legales */
    public function last(): ?array
    {
        $body = $this->context->elevate(fn (): mixed => DB::table('web_page_versions')->orderByDesc('number')->value('body_json'));

        return is_string($body) ? self::decode($body) : null;
    }

    /** @return array<string, mixed> */
    public function draft(): array
    {
        $saved = DB::table('web_pages')->value('draft_json');
        if (is_string($saved)) {
            return self::decode($saved);
        }
        $own = DB::table('tenant_settings')->sole(['contact_phone', 'contact_email', 'address']);

        return WebBody::first(['name' => (string) DB::table('tenants')->value('name'), 'phone' => $own->contact_phone, 'email' => $own->contact_email, 'address' => $own->address], $this->features->sells());
    }

    /** @return array{published_at: string|null, changed: bool} */
    public function state(): array
    {
        $last = DB::table('web_page_versions')->orderByDesc('number')->first(['body_json', 'created_at']);

        return ['published_at' => $last === null ? null : Date::parse((string) $last->created_at)->toIso8601String(), 'changed' => $last === null || self::decode((string) $last->body_json) !== $this->draft()];
    }

    /**
     * @param  array<mixed>  $sent
     *
     * @throws ValidationException
     */
    public function save(array $sent): void
    {
        $new = WebBody::read($sent);
        DB::transaction(function () use ($new): void {
            $this->lock();
            $now = $this->draft();
            $this->keep([...$now, ...($this->ownBrand() ? $new : WebBody::onlyTexts($new, $now))]);
        });
    }

    /** @throws ValidationException */
    public function publish(): void
    {
        DB::transaction(function (): void {
            $this->lock();
            $body = $this->draft();
            WebBody::mayPublish($body);
            $number = (int) DB::table('web_page_versions')->max('number') + 1;
            $this->keep($body);
            DB::table('web_page_versions')->insert(['tenant_id' => $this->context->tenantId(), 'number' => $number, 'body_json' => json_encode($body, JSON_THROW_ON_ERROR), 'author' => $this->author()]);
            DB::table('web_page_versions')->where('number', '<=', $number - self::KEPT)->delete();
            $this->features->openWeb(true);
            $this->audit->note('institution.web_published', 'institution', $this->context->tenantId(), ['name' => "versión $number"]);
        });
    }

    /** Apagada, quien llega ve la pantalla de ingreso. Lo escrito queda. */
    public function turn(bool $on): void
    {
        abort_if($on && ! DB::table('web_page_versions')->exists(), 409, 'Primero publica la página.');
        DB::transaction(function () use ($on): void {
            $this->features->openWeb($on);
            $this->audit->note($on ? 'institution.web_opened' : 'institution.web_closed', 'institution', $this->context->tenantId(), []);
        });
    }

    /** @return list<array{id: string, number: int, at: string, author: string|null}> */
    public function versions(): array
    {
        return array_values(DB::table('web_page_versions')->orderByDesc('number')->get(['id', 'number', 'created_at', 'author'])
            ->map(fn (stdClass $v): array => ['id' => (string) $v->id, 'number' => (int) $v->number, 'at' => Date::parse((string) $v->created_at)->toIso8601String(), 'author' => is_string($v->author) ? $v->author : null])->all());
    }

    /** Vuelve al borrador: tampoco se ve hasta publicarla. */
    public function bringBack(string $version): void
    {
        $body = DB::table('web_page_versions')->where('id', $version)->value('body_json');
        abort_unless(is_string($body), 404);
        // Sin marca propia no se cambian las secciones, tampoco por este camino
        abort_unless($this->ownBrand(), 403, 'Tu plan no incluye cambiar el diseño de la página.');
        $this->keep(self::decode($body));
    }

    public function ownBrand(): bool
    {
        return $this->features->ownBrand();
    }

    private function author(): ?string
    {
        $id = (string) $this->context->userId();
        $who = $this->context->elevate(fn (): ?array => $this->people->describe([$id])[$id] ?? null);

        return $who === null ? null : mb_substr("{$who['first_name']} {$who['last_name']}", 0, 160);
    }

    private function lock(): void
    {
        DB::table('tenant_settings')->lockForUpdate()->value('tenant_id');
    }

    /** @param array<string, mixed> $body */
    private function keep(array $body): void
    {
        DB::table('web_pages')->upsert([['tenant_id' => $this->context->tenantId(), 'draft_json' => json_encode($body, JSON_THROW_ON_ERROR), 'updated_at' => now()]], ['tenant_id'], ['draft_json', 'updated_at']);
    }

    /** @return array<string, mixed> */
    private static function decode(string $json): array
    {
        $saved = json_decode($json, true, 512, JSON_THROW_ON_ERROR);

        return WebBody::whole(is_array($saved) ? $saved : []);
    }
}
