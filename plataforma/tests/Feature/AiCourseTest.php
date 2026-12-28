<?php

declare(strict_types=1);

use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Ask;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\Support\FakeAi;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    config(['services.ai.key' => 'de-prueba']);
    app()->instance(AiProvider::class, $this->ai = new FakeAi);
    $this->school = new School($this);
    foreach (['admin' => 'COORDINATOR', 'docente' => 'TEACHER', 'otro' => 'TEACHER', 'ana' => 'STUDENT'] as $name => $role) {
        $this->$name = $this->school->person($role, "$name@ejemplo.test");
    }
    $this->as = fn (string $who) => $this->school->call('DELETE', '/session') && $this->school->signIn("$who@ejemplo.test")->assertOk();
    $this->rows = fn (string $table) => School::db()->table($table)->where('tenant_id', $this->school->tenant);
    $this->gift = fn (int $n) => ($this->rows)('ai_credit_lots')->insert(['tenant_id' => $this->school->tenant, 'source' => 'GIFT', 'credits' => $n, 'remaining' => $n, 'reason' => 'Prueba', 'expires_at' => now()->addDays(90)]);
    $this->left = fn (): int => (int) ($this->rows)('ai_credit_lots')->sum('remaining');
    $this->start = fn (array $change = []) => $this->school->call('POST', '/ai/course', ['key' => (string) Str::uuid(), 'title' => 'Atención de reclamos', 'audience' => 'Personal nuevo', 'level' => 1, 'count' => 2, 'length' => 'SHORT', 'questions' => 3, 'material' => '', ...$change]);
    $this->question = fn (string $stem): array => ['kind' => 'single', 'stem' => $stem, 'explanation' => 'Porque sí se dijo.', 'options' => [['text' => 'Escuchar', 'correct' => true, 'why' => ''], ['text' => 'Discutir', 'correct' => false, 'why' => 'x']]];
    $this->ai->answers['WRITE'] = function (Ask $ask): ?array {
        if (! str_contains($ask->text, 'Los otros temas')) {
            return ['summary' => 'Atiende reclamos sin discutir.', 'topics' => [['title' => 'Escuchar primero', 'aim' => 'Deja hablar.'], ['title' => 'Dar una salida', 'aim' => 'Ofrece opciones.']]];
        }
        preg_match('/Tema \d+: (.+)/', $ask->text, $m);
        $topic = $m[1];

        return $topic === ($this->broken ?? null) ? null : ['text' => "# Uno\n\nTexto de la lección «{$topic}», con [un enlace](https://malo.test) y ![foto](x).\n\n- Una idea",
            'questions' => [($this->question)("¿Qué se hace en «{$topic}»?"), ['kind' => 'tf', 'statement' => "En «{$topic}» se escucha.", 'value' => true, 'explanation' => 'Así es.'], ['kind' => 'single', 'stem' => '¿Sin respuesta?', 'explanation' => 'x', 'options' => [['text' => 'a', 'correct' => false, 'why' => ''], ['text' => 'b', 'correct' => false, 'why' => '']]]]];
    };
    $this->ai->answers['CHECK'] = fn (): array => ['answers' => [['number' => 1, 'answer' => 'A', 'problem' => ''], ['number' => 2, 'answer' => 'falso', 'problem' => '']]];
    $this->topics = [['title' => 'Escuchar primero', 'aim' => 'Deja hablar.', 'from' => 1], ['title' => 'Dar opciones', 'aim' => '', 'from' => 2]];
    $this->write = fn () => $this->school->call('POST', '/ai/course/write', ['title' => 'Atender reclamos', 'topics' => $this->topics]);
    ($this->as)('docente');
});

it('propone temas, se corrigen, escribe cada uno, cobra lo entregado y nada existe en el curso hasta aprobarlo', function (): void {
    ($this->gift)(30);
    $this->school->call('GET', '/ai/course')->assertOk()->assertJsonPath('data', null);
    ($this->start)()->assertCreated()->assertJsonPath('data.stage', 'TOPICS')->assertJsonPath('data.topics.1.title', 'Dar una salida')->assertJsonPath('data.summary', 'Atiende reclamos sin discutir.');
    $tariff = $this->school->call('GET', '/ai/credits')->json('data.tariff');
    expect(($this->left)())->toBe(30 - $tariff['OUTLINE']);
    $this->school->call('POST', '/ai/course/finish')->assertStatus(409);

    ($this->write)()->assertOk()->assertJsonPath('data.stage', 'WRITING')->assertJsonPath('data.topics.0.state', 'DONE')->assertJsonPath('data.topics.0.questions', 2)->assertJsonPath('data.topics.0.discarded', 1);
    // De las tres preguntas de cada tema, una no servía: no se cobra
    expect(($this->left)())->toBe(30 - $tariff['OUTLINE'] - 2 * ($tariff['SHORT'] + 2 * $tariff['QUESTION']))
        ->and(($this->rows)('notifications')->where('user_id', $this->docente)->where('action_path', '/cursos/crear-con-ia')->exists())->toBeTrue();
    // Otro toque no lo pide otra vez
    ($this->write)()->assertStatus(409);

    $course = $this->school->call('POST', '/ai/course/finish')->assertCreated()->json('data.course_id');
    $this->school->call('GET', '/ai/course')->assertJsonPath('data', null);
    $shown = $this->school->call('GET', "/courses/$course")->assertOk()->assertJsonPath('data.title', 'Atender reclamos')->json('data');
    expect(array_column($shown['sections'], 'title'))->toBe(['Escuchar primero', 'Dar opciones'])->and(array_merge(...array_column($shown['sections'], 'items')))->toBe([])->and(($this->rows)('questions')->count())->toBe(0);

    $items = $this->school->call('GET', "/ai/courses/$course/review")->assertOk()->assertJsonCount(4, 'data')->json('data');
    expect($items[0]['text'])->toContain('## Uno')->toContain('un enlace')->not->toContain('malo.test')->not->toContain('![')
        ->and($items[1]['title'])->toBe('Comprueba: Escuchar primero')->and(array_column($items[1]['questions'], 'doubt'))->toBe([null, 'Al resolverla aparte salió otra respuesta.']);

    // Corregida a mal no entra, y no queda nada a medias
    $bad = $items[1]['questions'];
    $bad[0]['options'][0]['correct'] = false;
    $this->school->call('POST', "/ai/review/{$items[1]['id']}", ['title' => 'x', 'questions' => $bad])->assertStatus(422)->assertJsonValidationErrors('questions.0');
    $this->school->call('POST', "/ai/review/{$items[1]['id']}", ['title' => 'x', 'questions' => []])->assertStatus(422);
    // El cuestionario se aprobó antes: la lección igual queda primero
    $good = $items[1]['questions'];
    $good[1]['statement'] = 'Discutir ayuda.';
    $good[1]['value'] = false;
    $this->school->call('POST', "/ai/review/{$items[1]['id']}", ['title' => 'Comprueba lo leído', 'questions' => $good])->assertNoContent();
    $this->school->call('POST', "/ai/review/{$items[0]['id']}", ['title' => 'Lección', 'text' => 'Corregida.'])->assertNoContent();
    $this->school->call('POST', "/ai/review/{$items[0]['id']}", ['title' => 'Lección', 'text' => 'Otra vez.'])->assertNotFound();
    $this->school->call('DELETE', "/ai/review/{$items[2]['id']}")->assertNoContent();
    $shown = $this->school->call('GET', "/courses/$course")->json('data');
    expect(array_column($shown['sections'][0]['items'], 'title'))->toBe(['Lección', 'Comprueba lo leído'])
        ->and(($this->rows)('questions')->pluck('status')->unique()->all())->toBe(['PUBLISHED'])->and(($this->rows)('questions')->pluck('reviewed_by')->unique()->all())->toBe([$this->docente])
        ->and(($this->rows)('audit_events')->where('action', 'course.ai_approved')->count())->toBe(2);
    $this->school->call('POST', "/courses/$course/publish")->assertOk();
    $published = json_encode(($this->rows)('course_versions')->get());
    expect($published)->toContain('Corregida')->not->toContain('Dar opciones»');
    $this->school->call('GET', "/ai/courses/$course/review")->assertJsonCount(1, 'data');
});

it('si la IA falla en un tema, los demás quedan y se cobran, y se retoma solo el que falta', function (): void {
    ($this->gift)(30);
    ($this->start)();
    $before = ($this->left)();
    $this->broken = 'Dar opciones';
    ($this->write)()->assertJsonPath('data.topics.0.state', 'DONE')->assertJsonPath('data.topics.1.state', 'FAILED')->assertJsonPath('data.topics.1.problem', 'La IA no respondió bien. No se gastaron créditos. Intenta otra vez.');
    $one = $before - ($this->left)();
    $this->broken = null;
    $this->school->call('POST', '/ai/course/retry')->assertOk()->assertJsonPath('data.topics.1.state', 'DONE');
    expect($before - ($this->left)())->toBe(2 * $one);
    $this->school->call('POST', '/ai/course/retry')->assertOk();
    expect($before - ($this->left)())->toBe(2 * $one);
});

it('o alcanza para todos los temas o no se empieza ninguno', function (): void {
    ($this->gift)(6);
    ($this->start)();
    $left = ($this->left)();
    ($this->write)()->assertStatus(402)->assertJson(['code' => 'AI_CREDITS_REQUIRED', 'have' => $left]);
    expect(($this->left)())->toBe($left);
    // Los temas siguen ahí para cuando haya créditos
    $this->school->call('GET', '/ai/course')->assertJsonPath('data.stage', 'TOPICS');
    ($this->start)(['count' => 7])->assertStatus(422);
    ($this->start)(['title' => ' '])->assertStatus(422);
    ($this->start)(['questions' => 4])->assertStatus(422);
});

it('mientras se escribe no se puede empezar otro ni terminarlo, y descartarlo no cobra lo que faltaba', function (): void {
    ($this->gift)(30);
    ($this->start)();
    $left = ($this->left)();
    Queue::fake();
    ($this->write)()->assertJsonPath('data.topics.0.state', 'WRITING');
    ($this->start)()->assertStatus(409);
    $this->school->call('POST', '/ai/course/finish')->assertStatus(409);
    $this->school->call('DELETE', '/ai/course')->assertNoContent();
    foreach (Queue::pushedJobs() as $jobs) {
        foreach ($jobs as $pushed) {
            app()->call([$pushed['job'], 'handle']);
        }
    }
    expect(($this->left)())->toBe($left);
});

it('el ejemplo es gratis, se le quitan temas y se corrige, pero no se le agregan', function (): void {
    $this->school->call('POST', '/ai/course/example')->assertCreated()->assertJsonPath('data.example', true)->assertJsonPath('data.stage', 'TOPICS')->assertJsonCount(3, 'data.topics');
    $this->school->call('POST', '/ai/course/write', ['title' => 'Mi dinero', 'topics' => [['title' => 'Nuevo', 'aim' => '', 'from' => null]]])->assertStatus(422);
    $this->school->call('POST', '/ai/course/write', ['title' => 'Mi dinero', 'topics' => [['title' => 'Un fondo', 'aim' => '', 'from' => 3]]])->assertOk();
    $course = $this->school->call('POST', '/ai/course/finish')->assertCreated()->json('data.course_id');
    $items = $this->school->call('GET', "/ai/courses/$course/review")->assertJsonCount(2, 'data')->json('data');
    expect($items[0]['title'])->toBe('Lección: Un fondo')->and($items[0]['text'])->toContain('Ana tiene S/ 600')->and($this->ai->asked)->toBe([]);
    $this->school->call('POST', "/ai/review/{$items[1]['id']}", ['title' => $items[1]['title'], 'questions' => $items[1]['questions']])->assertNoContent();
});

it('en un nido son cuentos, sin nivel ni preguntas', function (): void {
    ($this->rows)('tenant_settings')->update(['level' => 'KINDER']);
    ($this->gift)(30);
    ($this->start)(['level' => null, 'questions' => 8])->assertCreated()->assertJsonPath('data.brief.questions', 0);
    ($this->write)()->assertJsonPath('data.topics.0.questions', 0);
    expect(end($this->ai->asked)->system)->toContain('cuento');
    $course = $this->school->call('POST', '/ai/course/finish')->json('data.course_id');
    $this->school->call('GET', "/ai/courses/$course/review")->assertJsonCount(2, 'data')->assertJsonPath('data.0.title', 'Escuchar primero');
    $this->school->call('POST', '/ai/course/example')->assertJsonCount(2, 'data.topics');
});

it('nadie ve el curso con IA de otra persona, y el alumno nada', function (): void {
    ($this->gift)(30);
    ($this->start)();
    ($this->write)();
    $course = $this->school->call('POST', '/ai/course/finish')->json('data.course_id');
    $item = $this->school->call('GET', "/ai/courses/$course/review")->json('data.0.id');
    ($this->start)();
    ($this->as)('otro');
    $this->school->call('GET', '/ai/course')->assertJsonPath('data', null);
    $this->school->call('POST', '/ai/course/write', ['title' => 'x', 'topics' => $this->topics])->assertNotFound();
    $this->school->call('GET', "/ai/courses/$course/review")->assertForbidden();
    $this->school->call('POST', "/ai/review/$item", ['title' => 'x', 'text' => 'x'])->assertForbidden();
    $this->school->call('DELETE', "/ai/review/$item")->assertForbidden();
    ($this->as)('ana');
    $this->school->call('GET', '/ai/course')->assertForbidden();
    $this->school->call('GET', "/ai/courses/$course/review")->assertForbidden();
});

it('un material se pide para un curso propio, se cobra por su largo y vuelve como borrador', function (): void {
    ($this->gift)(30);
    $course = $this->school->call('POST', '/courses', ['title' => 'Ciencias'])->assertCreated()->json('data.id');
    $this->ai->answers['WRITE'] = fn () => ['title' => 'El agua', 'text' => "Sube y baja todo el tiempo.\n\n<b>Mira</b> [esto](http://malo.test)"];
    $order = ['key' => (string) Str::uuid(), 'course_id' => $course, 'kind' => 'WORKSHEET', 'topic' => 'El ciclo del agua', 'audience' => 'Secundaria', 'length' => 'LONG', 'material' => ''];
    $id = $this->school->call('POST', '/ai/materials', $order)->assertCreated()->json('data.id');
    expect($this->school->call('POST', '/ai/materials', $order)->json('data.id'))->toBe($id);
    $tariff = $this->school->call('GET', '/ai/credits')->json('data.tariff');
    $draft = $this->school->call('GET', "/ai/jobs/$id")->assertOk()->assertJsonPath('data.charged', $tariff['LONG'])->assertJsonPath('data.material.title', 'El agua')->json('data.material.text');
    expect($draft)->not->toContain('malo.test')->and(($this->left)())->toBe(30 - $tariff['LONG'])->and($this->ai->asked[0]->system)->toContain('ficha de práctica')
        ->and($this->school->call('GET', "/courses/$course")->json('data.sections.0.items'))->toBe([]);
    // En el jardín elige uno de los dibujos que se le ofrecen, y ningún otro
    $this->ai->answers['WRITE'] = fn () => ['title' => 'La semilla', 'text' => 'Una semilla dormía bajo la tierra.', 'drawing' => 'flor'];
    foreach ([['flor' => 'Una flor', '../malo' => 'X'], ['sol' => 'El sol']] as $n => $drawings) {
        $story = $this->school->call('POST', '/ai/materials', [...$order, 'key' => (string) Str::uuid(), 'kind' => 'STORY', 'length' => 'SHORT', 'drawings' => $drawings])->assertCreated()->json('data.id');
        expect($this->school->call('GET', "/ai/jobs/$story")->json('data.material.drawing'))->toBe($n === 0 ? 'flor' : null);
    }
    // Un material no es un lote de preguntas
    $this->school->call('POST', "/ai/jobs/$id/questions", ['numbers' => [1]])->assertStatus(409);
    $this->school->call('POST', '/ai/materials', [...$order, 'kind' => 'QUESTIONS'])->assertStatus(422);
    ($this->as)('otro');
    $this->school->call('POST', '/ai/materials', [...$order, 'key' => (string) Str::uuid()])->assertForbidden();
});
