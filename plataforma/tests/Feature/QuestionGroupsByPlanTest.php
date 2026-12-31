<?php

declare(strict_types=1);

use App\Modules\Questions\Application\Import\QuestionSheet;
use App\Modules\Questions\Domain\KindCatalog;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Tests\Support\School;

beforeEach(function (): void {
    Mail::fake();
    $this->school = new School($this);
    $this->docente = $this->school->person('TEACHER', 'docente@ejemplo.test');
    $this->school->person('COORDINATOR', 'admin@ejemplo.test');
    School::$audio = $this->school->file($this->docente);
    School::$image = $this->school->picture($this->docente);
    $this->owner = platformAdmin();
    $this->plan = School::db()->table('plans')->where('code', 'PROFESIONAL')->first();
    /** Con esos límites encima de los del plan; en $without, los que su contrato no nombra. */
    $this->contract = function (array $limits = [], array $without = []): void {
        $all = [...School::db()->table('plan_limits')->where('plan_id', $this->plan->id)->pluck('value', 'key')->all(), ...$limits];
        School::db()->table('tenant_subscriptions')->updateOrInsert(['tenant_id' => $this->school->tenant], ['plan_id' => $this->plan->id, 'plan_name' => $this->plan->name, 'is_trial' => false, 'price' => 590,
            'started_on' => now('America/Lima')->subDays(60)->toDateString(), 'ends_on' => now('America/Lima')->addDays(20)->toDateString(), 'limits_json' => json_encode(array_diff_key($all, array_flip($without)))]);
    };
    $this->cap = fn (string $key): ?int => School::db()->scalar('select app.plan_cap(?, ?)', [$this->school->tenant, $key]);
    $this->enter = function (string $who = 'docente'): void {
        $this->school->call('DELETE', '/session');
        $this->school->signIn("$who@ejemplo.test")->assertOk();
    };
    $this->topic = function (): array {
        $bank = $this->school->call('GET', '/bank')->json('data.id');

        return [$bank, $this->school->call('POST', "/banks/$bank/topics", ['title' => 'Repaso'])->json('topic_id')];
    };
    $this->team = fn (string $method, string $path, array $data = []) => asTeam($this, $this->owner)->json($method, PLATFORM.$path, $data);
});

it('ningún plan pierde nada: todos traen los dos grupos, y un contrato anterior que no los nombra también', function (): void {
    $plans = School::db()->table('plans')->whereIn('code', ['DOCENTE', 'PRUEBA', 'INICIAL', 'PROFESIONAL', 'BUSINESS', 'ENTERPRISE'])->pluck('id');
    expect(School::db()->table('plan_limits')->whereIn('plan_id', $plans)->whereIn('key', ['GAMES', 'HEALTH'])->where('value', 1)->count())->toBe(12);

    ($this->contract)(without: ['GAMES', 'HEALTH', 'MATH']);
    // Solo estos dos: lo demás que el contrato no nombra sigue valiendo 0
    expect(($this->cap)('GAMES'))->toBe(1)->and(($this->cap)('HEALTH'))->toBe(1)->and(($this->cap)('MATH'))->toBe(0);
    ($this->enter)();
    [$bank, $topic] = ($this->topic)();
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'crossword'))->assertCreated();
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'hotspot'))->assertCreated();
    expect(array_keys($this->school->call('GET', '/questions/kinds')->assertOk()->json('data.locked')))->toEqualCanonicalizing(KindCatalog::MATH);
    ($this->enter)('admin');
    expect(collect($this->school->call('GET', '/institution/plan')->json('data.features'))->whereIn('key', ['GAMES', 'HEALTH'])->pluck('on')->all())->toBe([true, true]);

    // Tampoco los pierde un cambio que se le anunció antes de que existieran
    School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->update(['next_limits_json' => json_encode(['STUDENTS' => 10]), 'next_limits_on' => now('America/Lima')->addDays(3)->toDateString(), 'next_limits_note' => 'Cambio']);
    $changes = implode(' ', $this->school->call('GET', '/institution/plan')->json('data.next.changes'));
    expect($changes)->toContain('Alumnos')->not->toContain('Juegos')->not->toContain('Salud');
    School::db()->table('tenant_subscriptions')->where('tenant_id', $this->school->tenant)->update(['next_limits_on' => now('America/Lima')->toDateString()]);
    expect(($this->cap)('GAMES'))->toBe(1)->and(($this->cap)('STUDENTS'))->toBe(10);
});

it('sin el grupo en el plan se ve por qué y no se crea, de ninguna forma', function (string $key, string $kind, string $name): void {
    ($this->contract)([$key => 0]);
    ($this->enter)();
    [$bank, $topic] = ($this->topic)();
    $why = "Tu plan no incluye «{$name}». Lo que ya tienes sigue igual.";
    $locked = $this->school->call('GET', '/questions/kinds')->assertOk()->json('data.locked');
    expect(array_keys($locked))->toEqualCanonicalizing(KindCatalog::BY_PLAN[$key])->and(array_unique(array_values($locked)))->toBe([$why]);
    $this->school->call('POST', "/banks/$bank/questions", question($topic, $kind))->assertStatus(402)->assertJson(['code' => 'PLAN_LIMIT', 'key' => $key, 'message' => $why]);
    $this->school->call('POST', "/banks/$bank/questions", question($topic, 'single'))->assertCreated();
    expect(School::db()->table('questions')->where('tenant_id', $this->school->tenant)->count())->toBe(1);

    // El equipo lo concede: basta volver a abrir la pantalla
    ($this->contract)([$key => 1]);
    expect($this->school->call('GET', '/questions/kinds')->json('data.locked'))->toBe([]);
    $this->school->call('POST', "/banks/$bank/questions", question($topic, $kind))->assertCreated();
})->with([
    ['GAMES', 'crossword', 'Juegos que enseñan, explorar y decidir'],
    ['GAMES', 'timeline', 'Juegos que enseñan, explorar y decidir'],
    ['HEALTH', 'hotspot', 'Salud y trabajo'],
    ['MATH', 'quantity', 'Matemática e ingeniería'],
]);

it('lo ya creado sigue igual al bajar de plan: se edita, se usa y una alumna lo responde en su cuestionario', function (): void {
    $ana = $this->school->person('STUDENT', 'ana@ejemplo.test');
    ($this->contract)();
    ($this->enter)();
    [$bank, $topic] = ($this->topic)();
    $ids = array_map(fn (string $kind): string => $this->school->call('POST', "/banks/$bank/questions", question($topic, $kind))->assertCreated()->json('data.id'), ['wordsearch', 'hotspot']);
    $quiz = fn (string $course, string $section) => $this->school->call('POST', "/courses/$course/items", ['section_id' => $section, 'type' => 'QUIZ', 'title' => 'Práctica', 'rule' => [], 'graded' => [
        'minutes' => 10, 'attempts' => 1, 'policy' => 'BEST', 'shuffle' => false, 'answers' => 'END', 'questions' => array_map(fn (string $id): array => ['id' => $id, 'points' => 1], $ids)]])->assertCreated()->json('data.sections.0.items');
    [$course] = activity($this->school, $ids, $ana);
    $section = $this->school->call('GET', "/courses/$course")->json('data.sections.0.id');
    $old = array_column($quiz($course, $section), 'id', 'type')['QUIZ'];

    ($this->contract)(['GAMES' => 0, 'HEALTH' => 0]);
    $this->school->call('PUT', "/questions/{$ids[0]}", question($topic, 'wordsearch', ['stem' => 'Busca las palabras del tema']))->assertOk();
    // También en un cuestionario nuevo
    $quiz($course, $section);
    // Y si vuelve a subir el archivo donde estaba, no se detiene: ya estaba
    $out = $this->school->call('GET', "/banks/$bank/export?format=json&kind=wordsearch")->assertOk()->json('data.text');
    $this->school->call('POST', "/banks/$bank/import", ['text' => $out, 'save' => true])->assertOk()->assertJsonPath('data.repeated', 1);

    ($this->enter)('ana');
    $attempt = $this->school->call('POST', "/learn/courses/$course/quizzes/$old/attempts")->assertOk()->json('data');
    expect(array_column($attempt['questions'], 'kind'))->toEqualCanonicalizing(['wordsearch', 'hotspot']);
    $this->school->call('POST', "/quiz-attempts/{$attempt['id']}/finish")->assertNoContent();
});

it('renovar el mismo plan no le quita lo que tenía aunque el plan ya no lo traiga, y anunciarlo avisa 30 días antes', function (): void {
    $keys = School::db()->table('plan_limits')->where('plan_id', $this->plan->id)->pluck('value', 'key')->all();
    $body = ['name' => 'Plan '.Str::random(6), 'price_month' => 100, 'price_year' => null, 'public' => false, 'active' => true, 'limits' => $keys];
    ($this->team)('POST', '/plans', $body)->assertOk();
    $plan = School::db()->table('plans')->where('name', $body['name'])->value('id');
    $day = fn (int $days): string => now('America/Lima')->addDays($days)->toDateString();
    School::db()->table('tenant_subscriptions')->updateOrInsert(['tenant_id' => $this->school->tenant], ['plan_id' => $plan, 'plan_name' => $body['name'], 'is_trial' => false, 'price' => 100, 'started_on' => $day(-60), 'ends_on' => $day(5),
        'limits_json' => json_encode(array_diff_key($keys, ['GAMES' => 1, 'HEALTH' => 1]))]);
    // Su contrato no los nombra, pero no hay ningún cambio que anunciar
    ($this->team)('POST', "/plans/$plan/announce", ['on' => $day(30), 'note' => 'x'])->assertJsonValidationErrorFor('on');

    ($this->team)('PUT', "/plans/$plan", [...$body, 'limits' => [...$keys, 'GAMES' => 0]])->assertOk();
    ($this->team)('PUT', "/clients/{$this->school->tenant}/plan", ['plan_id' => $plan, 'price' => 100, 'period' => 'MONTH', 'ends_on' => $day(40)])->assertOk();
    expect(($this->cap)('GAMES'))->toBe(1);
    ($this->team)('POST', "/plans/$plan/announce", ['on' => $day(29), 'note' => 'x'])->assertJsonValidationErrorFor('on');
    ($this->team)('POST', "/plans/$plan/announce", ['on' => $day(30), 'note' => 'Ajustamos los planes.'])->assertOk()->assertJsonPath('data.told', 1);
    expect(($this->cap)('GAMES'))->toBe(1);
    ($this->enter)('admin');
    expect($this->school->call('GET', '/institution/plan')->json('data.next.changes'))->toBe(['Juegos que enseñan, explorar y decidir: deja de incluirse']);
});

it('la plantilla de Excel trae los tipos que el servidor dice que acepta, y la de uno solo trae ese', function (): void {
    ($this->enter)();
    [$bank] = ($this->topic)();
    $sheet = $this->school->call('GET', '/questions/kinds')->assertOk()->json('data.sheet');
    expect($sheet)->toBe(QuestionSheet::kinds())->and(array_diff($sheet, KindCatalog::codes()))->toBe([]);
    $file = fn (string $query = ''): array => [($r = $this->school->call('GET', "/questions/import/template$query")->assertOk()->baseResponse)->getFile()->getContent(), $r->headers->get('content-disposition')];
    $bring = fn (string $content, bool $save) => $this->school->call('POST', "/banks/$bank/import", ['file' => UploadedFile::fake()->createWithContent('p.xlsx', $content), 'save' => $save])->assertOk()->json('data');
    foreach ($sheet as $kind) {
        [$content, $name] = $file("?kind=$kind");
        $found = $bring($content, false);
        expect($found['errors'])->toBe([])->and(array_values(array_unique(array_column($found['ready'], 'kind'))))->toBe([$kind])->and($name)->toContain('plantilla-')->not->toContain('preguntas');
    }
    $this->school->call('GET', '/questions/import/template?kind=matrix')->assertUnprocessable();

    // Un solo archivo con filas de tipos distintos: cada una entra como su tipo
    $done = $bring($file()[0], true);
    expect($done['errors'])->toBe([])->and(array_values(array_unique(array_column($done['ready'], 'kind'))))->toEqualCanonicalizing($sheet);

    // Exportar, corregir y volver a subir actualiza las mismas
    $before = School::db()->table('questions')->where('tenant_id', $this->school->tenant)->count();
    $out = base64_decode((string) $this->school->call('GET', "/banks/$bank/export?format=xlsx")->assertOk()->json('data.text'));
    $again = $this->school->call('POST', "/banks/$bank/import", ['file' => UploadedFile::fake()->createWithContent('p.xlsx', $out), 'save' => true, 'repeated' => 'replace'])->assertOk()->json('data');
    expect($again['replaced'])->toBe($before)->and(School::db()->table('questions')->where('tenant_id', $this->school->tenant)->count())->toBe($before);
});

it('a la IA tampoco se le piden: se dice antes de cobrar', function (): void {
    config(['services.ai.key' => 'prueba']);
    ($this->contract)(['GAMES' => 0]);
    ($this->enter)();
    $order = ['key' => (string) Str::uuid(), 'bank_id' => $this->school->call('GET', '/bank')->json('data.id'), 'topic' => 'Tema', 'level' => 2, 'count' => 3, 'kinds' => ['single', 'crossword'], 'material' => ''];
    $errors = $this->school->call('POST', '/ai/questions', $order)->assertUnprocessable()->json('errors');
    expect($errors)->toBe(['kinds' => ['Tu plan no incluye «Juegos que enseñan, explorar y decidir». Lo que ya tienes sigue igual. Elige otros tipos.']])
        ->and(School::db()->table('ai_jobs')->where('tenant_id', $this->school->tenant)->count())->toBe(0);
});

it('un alumno no pregunta por los tipos', function (): void {
    $this->school->person('STUDENT', 'ana@ejemplo.test');
    ($this->enter)('ana');
    $this->school->call('GET', '/questions/kinds')->assertForbidden();
});
