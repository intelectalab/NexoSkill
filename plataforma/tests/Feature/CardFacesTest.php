<?php

declare(strict_types=1);

use App\Modules\Teachers\Application\MoveContent;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\School;

/** Cartas con imagen: en Memoria y en las fichas de repaso, cada lado lleva texto, imagen o las dos cosas. */
beforeEach(function (): void {
    Storage::fake(config()->string('filesystems.files_disk'));
    $this->school = new School($this);
    $this->own = 'docente-'.Str::lower(Str::random(8)).'@ejemplo.test';
    $this->teacher = $this->school->person('TEACHER', $this->own);
    $this->ana = $this->school->person(email: 'ana@ejemplo.test');
    $this->as = fn (string $email) => $this->school->call('DELETE', '/session') && $this->school->signIn($email)->assertOk();
    ($this->as)($this->own);
    $this->bank = $this->school->call('GET', '/bank')->json('data.id');
    $this->topic = $this->school->call('POST', "/banks/{$this->bank}/topics", ['unit' => 'Animales', 'title' => 'Crías'])->json('topic_id');
    $this->photo = fn (string $alt, int $width = 1200, int $height = 800): string => $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('foto-secreta.jpg', $width, $height), 'alt' => $alt, 'author' => 'Rosa', 'license' => 'OWN'])->assertCreated()->json('data.id');
    $this->save = fn (string $kind, array $content) => $this->school->call('POST', "/banks/{$this->bank}/questions", question($this->topic, $kind, ['content' => $content]));
    $this->img = fn (string $id): array => ['image' => ['id' => $id, 'ratio' => 1.5]];
    /** Texto con imagen, imagen con imagen y texto con texto. */
    $this->mixed = fn (string $hen, string $cow, string $calf): array => ['pairs' => [
        ['a' => '', 'b' => 'Pollito', 'pictures' => ['a' => ($this->img)($hen)]],
        ['a' => 'Vaca', 'b' => '', 'pictures' => ['a' => ($this->img)($cow), 'b' => ($this->img)($calf)]],
        ['a' => 'Oveja', 'b' => 'Cordero'],
    ]];
});

it('una pareja lleva imagen en un lado o en los dos, y vuelve igual al formulario', function (): void {
    [$hen, $cow, $calf] = array_map($this->photo, ['Gallina', 'Vaca en el campo', 'Ternero']);
    $saved = ($this->save)('memory_pairs', ($this->mixed)($hen, $cow, $calf))->assertCreated()->json('data');
    $pairs = $saved['content']['pairs'];
    expect($pairs[0])->toMatchArray(['a' => '', 'b' => 'Pollito'])->and($pairs[0]['pictures'])->toHaveKeys(['a'])->not->toHaveKey('b')
        ->and($pairs[0]['pictures']['a']['image'])->toMatchArray(['id' => $hen, 'alt' => 'Gallina'])
        ->and($pairs[1]['pictures']['b']['image']['id'])->toBe($calf)
        // La de puro texto se guarda como siempre
        ->and($pairs[2])->toEqual(['a' => 'Oveja', 'b' => 'Cordero']);
    $this->school->call('PUT', "/questions/{$saved['id']}", [...question($this->topic, 'memory_pairs'), 'content' => $saved['content']])->assertOk()->assertJsonPath('data.content', $saved['content']);

    // Está en la clave, no en lo visible: igual no se puede borrar
    $this->school->call('DELETE', "/images/$calf")->assertJsonValidationErrorFor('image');
});

it('no se guarda sin texto ni imagen, con una de fuera ni con la misma imagen en los dos lados', function (): void {
    [$hen, $cow, $calf] = array_map($this->photo, ['Gallina', 'Vaca', 'Ternero']);
    $good = ($this->mixed)($hen, $cow, $calf);
    $with = function (int $at, array $pair) use ($good): array {
        $good['pairs'][$at] = $pair;

        return $good;
    };
    ($this->save)('memory_pairs', $with(0, ['a' => '', 'b' => 'Pollito']))->assertJsonValidationErrorFor('content.pairs.0.a');
    ($this->save)('memory_pairs', $with(0, ['a' => '', 'b' => '', 'pictures' => ['a' => ($this->img)($hen), 'b' => ($this->img)($hen)]]))->assertJsonValidationErrorFor('content.pairs.0.b');
    ($this->save)('memory_pairs', $with(0, ['a' => 'Gallina', 'b' => 'Pollito', 'pictures' => ['a' => ($this->img)($hen), 'b' => ($this->img)($hen)]]))->assertJsonValidationErrorFor('content.pairs.0.b');
    ($this->save)('memory_pairs', $with(2, ['a' => '', 'b' => 'Cordero', 'pictures' => ['a' => ($this->img)($hen)]]))->assertJsonValidationErrorFor('content.pairs.2.a');
    ($this->save)('memory_pairs', $with(2, ['a' => 'Oveja', 'b' => '', 'pictures' => ['b' => ($this->img)($hen)]]))->assertJsonValidationErrorFor('content.pairs.2.b');
    ($this->save)('memory_pairs', $with(0, ['a' => '', 'b' => 'Pollito', 'pictures' => ['a' => ($this->img)((string) Str::uuid())]]))->assertJsonValidationErrorFor('content.pairs.0.pictures.a.image');
    ($this->save)('recall_cards', ['cards' => [['front' => '', 'back' => '', 'pictures' => ['front' => ($this->img)($hen), 'back' => ($this->img)($hen)]], ['front' => 'b', 'back' => 'c'], ['front' => 'd', 'back' => 'e']]])
        ->assertJsonValidationErrorFor('content.cards.0.back');
    // Sin decir qué se ve, la imagen no entra
    $this->school->call('POST', '/images', ['file' => UploadedFile::fake()->image('x.png'), 'alt' => ' ', 'author' => 'Rosa', 'license' => 'OWN'])->assertJsonValidationErrorFor('alt');
});

it('de una carta tapada no llega nada; destapada llega achicada, y al final la solución trae sus imágenes', function (): void {
    [$hen, $cow, $calf] = array_map($this->photo, ['Gallina', 'Vaca en el campo', 'Ternero']);
    $id = ($this->save)('memory_pairs', ($this->mixed)($hen, $cow, $calf))->json('data.id');
    [$course, $item] = activity($this->school, [$id], $this->ana);
    ($this->as)('ana@ejemplo.test');
    $path = "/learn/courses/$course/items/$item";
    $first = $this->school->call('GET', $path)->assertOk();
    $q = $first->json('data.content.activity.questions.0');
    expect($q['prompt'])->toMatchArray(['total' => 3, 'pictures' => true]);
    foreach ([$hen, $cow, $calf, 'Gallina', 'Ternero', 'foto-secreta', 'Pollito'] as $clue) {
        expect($first->getContent())->not->toContain($clue);
    }
    expect(array_unique($q['board']['cards'], SORT_REGULAR))->toBe([['found' => false, 'text' => null]]);

    $turn = 0;
    $play = function (array $move) use (&$turn, $path, $q): array {
        return $this->school->call('POST', "$path/questions/{$q['id']}/moves", ['turn' => $turn++, 'move' => $move])->assertOk()->json('data');
    };
    $seen = null;
    foreach (range(0, 5) as $place) {
        $board = $play(['card' => $place])['board'];
        // Solo dicen algo las que están a la vista
        foreach ($board['cards'] as $i => $card) {
            expect($i === $place || $card['text'] !== null || $card === ['found' => false, 'text' => null])->toBeTrue();
        }
        $seen ??= $board['cards'][$place]['image'] ?? null;
    }
    expect($seen)->not->toBeNull()->and($seen['url'])->toContain('small=1')->toContain('signature=');
    $file = $this->school->call('GET', Str::after($seen['url'], '/api/v1'))->assertOk()->assertHeader('content-type', 'image/webp')->getContent();
    expect(max(array_slice(getimagesizefromstring((string) $file) ?: [0, 0], 0, 2)))->toBe(480);
    // Pedirla grande con el mismo enlace, no
    $this->school->call('GET', str_replace('small=1', 'small=0', Str::after($seen['url'], '/api/v1')))->assertForbidden();

    $end = $play(['stop' => true]);
    expect($end['result']['solution']['pairs'][0]['pictures']['a']['image'])->toMatchArray(['id' => $hen, 'alt' => 'Gallina'])->and($end['result']['solution']['pairs'][0]['pictures']['a']['image']['url'])->toContain('signature=');
    // Al volver a entrar también, con un enlace nuevo; lo guardado no lleva enlaces
    $again = $this->school->call('GET', $path)->json('data.content.activity.questions.0.result.solution.pairs.1.pictures.b.image');
    expect($again)->toMatchArray(['id' => $calf, 'alt' => 'Ternero'])->and($again['url'])->toContain('signature=')
        ->and(School::db()->table('submission_answers')->where('tenant_id', $this->school->tenant)->value('response_body'))->not->toContain('signature');
});

it('en una ficha, la imagen del reverso llega recién al voltearla', function (): void {
    $front = array_map(fn (int $n): string => ($this->photo)("Señal $n"), [1, 2, 3]);
    $back = array_map(fn (int $n): string => ($this->photo)("Detalle $n"), [1, 2, 3]);
    $cards = array_map(fn (string $f, string $b): array => ['front' => '', 'back' => 'Pare', 'pictures' => ['front' => ($this->img)($f), 'back' => ($this->img)($b)]], $front, $back);
    $data = [...question($this->topic, 'recall_cards', ['content' => ['cards' => $cards]]), 'seed' => 5];
    $start = $this->school->call('POST', '/questions/preview', $data)->assertOk();
    foreach ([...$back, 'Detalle', 'Pare'] as $clue) {
        expect($start->getContent())->not->toContain($clue);
    }
    expect($start->json('data.board'))->toMatchArray(['front' => '', 'back' => null])->and($start->json('data.board.pictures.front.image.alt'))->toStartWith('Señal');
    $flipped = $this->school->call('POST', '/questions/preview', [...$data, 'moves' => [['move' => ['flip' => true], 'at' => 1]]])->json('data.board');
    expect($flipped['back'])->toBe('Pare')->and($flipped['pictures']['back']['image']['alt'])->toStartWith('Detalle');
    $end = $this->school->call('POST', '/questions/preview', [...$data, 'moves' => [['move' => ['stop' => true], 'at' => 1]]])->json('data.result.solution.cards.2');
    expect($end['pictures']['back']['image'])->toMatchArray(['id' => $back[2], 'alt' => 'Detalle 3']);
});

it('al llevar el banco a otra institución, las imágenes de las cartas van con él', function (): void {
    School::db()->table('tenants')->where('id', $this->school->tenant)->update(['kind' => 'TEACHER', 'listed' => false]);
    $ids = array_map($this->photo, ['Gallina', 'Vaca', 'Ternero']);
    ($this->save)('memory_pairs', ($this->mixed)(...$ids))->assertCreated();
    $there = new School($this);
    $there->person('COORDINATOR', 'admin@ejemplo.test');
    $there->person('TEACHER', $this->own);
    $this->school->call('POST', '/transfers', ['to' => $there->tenant, 'courses' => [], 'bank' => true, 'declares' => true])->assertOk();
    $there->signIn('admin@ejemplo.test')->assertOk();
    $id = $there->call('GET', '/transfers/received')->json('data.0.id');
    Queue::fake([MoveContent::class]);
    $there->call('POST', "/transfers/$id/decision", ['accept' => true])->assertOk();
    app()->call([new MoveContent($id), 'handle']);

    $question = School::db()->table('questions')->where('tenant_id', $there->tenant)->value('id');
    $pairs = $there->call('GET', "/questions/$question")->assertOk()->json('data.content.pairs');
    expect($pairs[0]['pictures']['a']['image'])->toMatchArray(['alt' => 'Gallina'])->and($pairs[1]['pictures']['b']['image'])->toMatchArray(['alt' => 'Ternero'])
        ->and($pairs[0]['pictures']['a']['image']['id'])->not->toBe($ids[0])
        ->and(School::db()->table('files')->where('tenant_id', $there->tenant)->where('purpose', 'picture')->count())->toBe(3);
});
