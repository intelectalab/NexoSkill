<?php

declare(strict_types=1);

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Support\School;

beforeEach(function (): void {
    Storage::fake('s3');
    $this->school = new School($this);
    School::db()->table('tenant_settings')->where('tenant_id', $this->school->tenant)->update(['level' => 'ACADEMY', 'template_json' => '{"off":[]}']);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    ($this->as)('admin');
    $this->make = function (string $title, ?string $category = 'Ofimática', string $price = '100'): string {
        $course = $this->school->call('POST', '/courses', ['title' => $title, 'category' => $category])->assertCreated()->json('data');
        $this->school->call('POST', "/courses/{$course['id']}/items", ['section_id' => $course['sections'][0]['id'], 'type' => 'LINK', 'title' => 'Uno', 'url' => 'https://ejemplo.test/'])->assertCreated();
        $this->school->call('POST', "/courses/{$course['id']}/publish")->assertOk();
        $this->school->call('PUT', "/sales/offers/{$course['id']}", ['price' => $price, 'listed' => true])->assertOk();

        return $course['id'];
    };
    $this->excel = ($this->make)('Excel');
    $this->word = ($this->make)('Word');
    $this->yoga = ($this->make)('Yoga', 'Salud');
    $this->office = collect($this->school->call('GET', '/course-categories')->json('data'))->firstWhere('name', 'Ofimática')['id'];
    $this->titles = fn (array $courses): array => collect($courses)->pluck('title')->sort()->values()->all();
});

it('un plan y un paquete por categoría reciben los cursos nuevos solos; quitar la categoría avisa', function (): void {
    $this->school->call('POST', '/sales/plans', ['title' => 'Todo Office', 'price' => '50', 'listed' => true, 'courses' => [$this->yoga], 'categories' => [$this->office]])->assertSuccessful();
    $this->school->call('POST', '/sales/bundles', ['title' => 'Office', 'price' => '150', 'listed' => true, 'courses' => [], 'categories' => [$this->office]])->assertSuccessful();
    $plan = fn (): array => $this->school->call('GET', '/sales/plans')->json('data.0');
    $bundle = fn (): array => $this->school->call('GET', '/sales/offers')->json('bundles.0');
    expect(($this->titles)($plan()['courses']))->toBe(['Excel', 'Word', 'Yoga'])->and($plan()['loose'])->toBe([$this->yoga])->and($plan()['categories'])->toBe([$this->office])
        ->and(($this->titles)($bundle()['courses']))->toBe(['Excel', 'Word']);
    // Uno en borrador todavía no entra: dejaría el paquete sin poder venderse
    $draft = $this->school->call('POST', '/courses', ['title' => 'Borrador', 'category' => 'Ofimática'])->json('data.id');
    expect($bundle()['ready'])->toBeTrue()->and($bundle()['courses'])->toHaveCount(2);
    $access = ($this->make)('Access');
    expect(($this->titles)($plan()['courses']))->toBe(['Access', 'Excel', 'Word', 'Yoga'])->and(($this->titles)($bundle()['courses']))->toBe(['Access', 'Excel', 'Word']);
    // Cambiar el nombre no mueve nada; pasar un curso a otra categoría lo saca
    $this->school->call('PUT', "/course-categories/{$this->office}", ['name' => 'Oficina'])->assertOk();
    expect($plan()['courses'])->toHaveCount(4);
    $this->school->call('PUT', "/courses/$access", ['category' => 'Salud'])->assertOk();
    expect(($this->titles)($plan()['courses']))->toBe(['Excel', 'Word', 'Yoga']);
    $this->school->call('DELETE', "/course-categories/{$this->office}")->assertJsonValidationErrorFor('name');
    $this->school->call('POST', '/sales/plans', ['title' => 'Vacío', 'price' => '50', 'listed' => true, 'courses' => [], 'categories' => []])->assertJsonValidationErrorFor('courses');
    expect($draft)->toBeString();
});

it('un cupón vale en sus cursos y en ninguno más, y no se amplía solo', function (): void {
    $day = fn (int $n): string => now()->addDays($n)->toDateString();
    $this->school->call('POST', '/sales/coupons', ['code' => 'OFI20', 'percent' => 20, 'courses' => [$this->excel, $this->word], 'max_uses' => 10, 'starts_on' => $day(-1), 'ends_on' => $day(30), 'active' => true])->assertSuccessful();
    $access = ($this->make)('Access');
    ($this->as)('ana');
    $quote = fn (string $course) => $this->school->call('POST', '/catalog/quote', ['id' => $course, 'bundle' => false, 'coupon' => 'OFI20']);
    $quote($this->excel)->assertOk();
    $quote($this->yoga)->assertJsonValidationErrorFor('coupon');
    $quote($access)->assertJsonValidationErrorFor('coupon');
});

it('quien paga adjunta su comprobante y la administración lo ve al confirmar', function (): void {
    ($this->as)('ana');
    $order = $this->school->call('POST', "/catalog/{$this->excel}")->assertSuccessful()->json('data.id');
    $this->school->call('POST', '/purchases/receipts', ['file' => UploadedFile::fake()->createWithContent('virus.exe', 'MZ')])->assertJsonValidationErrorFor('file');
    $file = $this->school->call('POST', '/purchases/receipts', ['file' => UploadedFile::fake()->image('yape.jpg', 400, 800)])->assertCreated()->json('data.id');
    $this->school->call('POST', "/purchases/$order/payment", ['method' => 'YAPE', 'reference' => '0011223', 'receipt' => $file])->assertOk()->assertJsonPath('data.0.receipt.name', 'Tu comprobante');
    ($this->as)('admin');
    $this->school->call('POST', "/purchases/$order/payment", ['method' => 'YAPE', 'reference' => '1', 'receipt' => $file])->assertForbidden();
    $sale = $this->school->call('GET', '/sales?status=REVIEW')->assertOk()->json('data.0');
    expect($sale['reference'])->toBe('0011223')->and($sale['receipt'])->not->toBeNull()->and($sale['receipt']['url'])->toBeString();
    $this->school->call('POST', "/sales/$order/confirm")->assertSuccessful();
});

it('la institución decide cómo se entra: lo prohibido se rechaza y lo que ya estaba sigue', function (): void {
    $this->school->call('PUT', "/courses/{$this->excel}", ['self_enroll' => true])->assertOk();
    $this->school->call('PUT', '/enroll-ways', ['ways' => ['KEY'], 'self_first' => true])->assertOk()->assertJsonPath('data.self_first', false)->assertJsonPath('data.using.0.title', 'Excel');
    $this->school->call('PUT', "/courses/{$this->word}", ['self_enroll' => true])->assertJsonValidationErrorFor('self_enroll');
    $this->school->call('POST', '/courses', ['title' => 'Libre', 'self_enroll' => true])->assertJsonValidationErrorFor('self_enroll');
    // El que ya la usaba se sigue pudiendo guardar
    $this->school->call('PUT', "/courses/{$this->excel}", ['self_enroll' => true, 'hours' => 10])->assertOk()->assertJsonPath('data.self_enroll', true);
    $this->school->call('PUT', '/enroll-ways', ['ways' => ['SELF', 'KEY'], 'self_first' => true])->assertOk()->assertJsonCount(0, 'data.using');
    $this->school->call('POST', '/courses', ['title' => 'Nuevo'])->assertCreated()->assertJsonPath('data.self_enroll', true);
});
