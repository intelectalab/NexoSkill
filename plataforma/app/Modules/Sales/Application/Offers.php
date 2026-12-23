<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Application\Contracts\CourseSeats;
use App\Modules\Identity\Application\Contracts\AuditTrail;
use App\Modules\Identity\Application\Contracts\CurrentPerson;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;

/** A cuánto se vende cada curso y a dónde se paga. */
final readonly class Offers
{
    public function __construct(private TenantContext $context, private CurrentPerson $person, private CourseSeats $seats, private CourseDirectory $courses, private Orders $orders, private AuditTrail $audit) {}

    /** @return list<array<string, mixed>> lo que ve quien puede comprar */
    public function catalog(): array
    {
        /** @var array<string, string> $prices */
        $prices = DB::table('course_offers')->where('listed', true)->pluck('price', 'course_id')->all();
        $brochure = $prices === [] ? [] : $this->context->elevate(fn (): array => $this->seats->brochure(array_keys($prices)));
        $inside = $this->courses->attended($this->person->id());
        $orders = $this->orders->openByCourse();

        return array_values(array_map(fn (array $c): array => [...$c, 'price' => $prices[$c['id']], 'enrolled' => isset($inside[$c['id']]), 'order' => $orders[$c['id']] ?? null], $brochure));
    }

    /** @return list<array<string, mixed>> todos los cursos publicados, tengan precio o no */
    public function all(): array
    {
        $offers = DB::table('course_offers')->get(['course_id', 'price', 'listed'])->keyBy('course_id');

        return array_values(array_map(fn (array $c): array => ['id' => $c['id'], 'title' => $c['title'], 'price' => $offers->get($c['id'])?->price, 'listed' => (bool) $offers->get($c['id'])?->listed], $this->seats->brochure()));
    }

    /** Las órdenes ya hechas conservan su monto. */
    public function save(string $courseId, string $price, bool $listed): void
    {
        $course = $this->seats->brochure([$courseId])[$courseId] ?? abort(404);
        DB::transaction(function () use ($course, $price, $listed): void {
            DB::table('course_offers')->upsert([['tenant_id' => $this->context->tenantId(), 'course_id' => $course['id'], 'price' => $price, 'listed' => $listed]], ['tenant_id', 'course_id'], ['price', 'listed']);
            $this->audit->note('sale.price_changed', 'course', $course['id'], ['name' => $course['title'], 'price' => $price, 'listed' => $listed]);
        });
    }

    public function instructions(): ?string
    {
        $text = DB::table('sales_settings')->value('instructions');

        return is_string($text) ? $text : null;
    }

    public function explain(string $instructions): void
    {
        DB::transaction(function () use ($instructions): void {
            DB::table('sales_settings')->upsert([['tenant_id' => $this->context->tenantId(), 'instructions' => $instructions]], ['tenant_id'], ['instructions']);
            $this->audit->note('sale.instructions_changed', 'institution', $this->context->tenantId());
        });
    }
}
