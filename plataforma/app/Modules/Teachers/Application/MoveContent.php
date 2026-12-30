<?php

declare(strict_types=1);

namespace App\Modules\Teachers\Application;

use App\Modules\Courses\Application\Contracts\CourseParcels;
use App\Modules\Files\Application\Contracts\FileParcels;
use App\Modules\Identity\Application\Contracts\OnBehalfOf;
use App\Modules\Identity\Application\Contracts\StudentDirectory;
use App\Modules\Platform\Application\Contracts\TransferBook;
use App\Modules\Questions\Application\Contracts\BankParcels;
use App\Modules\Questions\Application\Contracts\ImageParcels;
use App\Modules\Teachers\Domain\Events\TransferMoved;
use App\Shared\Tenancy\TenantContext;
use Closure;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Ramsey\Uuid\Uuid;
use Throwable;

/**
 * Copia los cursos que un docente armó en su cuenta personal a su institución. Lee en una, con sus permisos, y escribe en
 * la otra con los suyos. Cada cosa recibe siempre el mismo id: correr dos veces no duplica nada.
 */
final class MoveContent implements ShouldQueue
{
    use Queueable;

    public int $timeout = 900;

    public int $tries = 1;

    private const string UUID = '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/';

    public function __construct(private readonly string $transferId) {}

    public function handle(TransferBook $book, TenantContext $context, OnBehalfOf $people, StudentDirectory $directory, CourseParcels $courses, BankParcels $banks, FileParcels $files, ImageParcels $images): void
    {
        $asked = $book->accepted($this->transferId);
        if ($asked === null) {
            return;
        }
        $owner = $context->runForTenant($asked['from'], fn (): ?string => $context->elevate(fn (): ?string => $directory->withRole('TEACHER')[0] ?? null));
        $report = [];
        foreach ($asked['items'] as $item) {
            $line = ['title' => $item['title'], 'done' => false, 'note' => null, 'left' => []];
            try {
                $parcel = $owner === null ? null : $context->runForTenant($asked['from'], fn (): mixed => $people->run($owner, function () use ($item, $courses, $banks, $files, $images): array {
                    $body = $item['type'] === 'COURSE' ? $courses->pack((string) $item['id']) : $banks->pack(null);
                    // Las fotos, los audios y los PDF van nombrados dentro del texto, de las preguntas y de las láminas
                    preg_match_all(self::UUID, json_encode($body, JSON_THROW_ON_ERROR), $found);

                    $taken = $files->pack(array_values(array_unique($found[0])));

                    return ['body' => $body, 'files' => $taken, 'images' => $images->pack(array_map(strval(...), array_column($taken, 'id')))];
                }));
                $line = $parcel === null ? [...$line, 'note' => 'Tu cuenta personal ya no está activa.']
                    : ($context->runForTenant($asked['to'], fn (): ?array => $people->run($asked['teacher_id'], fn (): array => $this->write($asked['to'], $asked['teacher_id'], $item, $parcel, $line, $courses, $banks, $files, $images)))
                        ?? [...$line, 'note' => 'La cuenta de docente en la institución ya no está activa.']);
            } catch (ValidationException $e) {
                $line['note'] = (string) collect($e->errors())->flatten()->first();
            } catch (Throwable $e) {
                report($e);
                $line['note'] = 'Ocurrió un problema al copiarlo. No quedó nada a medias: pide el traslado otra vez.';
            }
            $report[] = $line;
        }
        $book->finish($this->transferId, $report);
        $this->tell($context, $asked, $owner, $report);
    }

    /**
     * @param  array{type: string, id: string|null, title: string}  $item
     * @param  array{body: array<string, mixed>, files: list<array<string, mixed>>, images: list<array<string, mixed>>}  $parcel
     * @param  array{title: string, done: bool, note: string|null, left: list<string>}  $line
     * @return array{title: string, done: bool, note: string|null, left: list<string>}
     */
    private function write(string $to, string $teacher, array $item, array $parcel, array $line, CourseParcels $courses, BankParcels $banks, FileParcels $files, ImageParcels $images): array
    {
        $newId = fn (string $old): string => Uuid::uuid5($to, $old)->toString();
        $written = [];
        try {
            return DB::transaction(function () use ($item, $parcel, $line, $courses, $banks, $files, $images, $teacher, $newId, &$written): array {
                $written = $files->unpack($parcel['files'], $teacher, $newId);
                // Sin su ficha, una imagen no está en la biblioteca y no se ve
                $images->unpack($parcel['images'], $newId);
                $map = [];
                foreach (array_column($parcel['files'], 'id') as $id) {
                    $map[(string) $id] = $newId((string) $id);
                }
                /** @var array<string, mixed> $body */
                $body = json_decode(strtr(json_encode($parcel['body'], JSON_THROW_ON_ERROR), $map), true, flags: JSON_THROW_ON_ERROR);
                if ($item['type'] === 'COURSE') {
                    $done = $courses->unpack($body, $newId);

                    return [...$line, 'done' => true, 'note' => $done['added'] ? null : 'Ya lo habías traído: se dejó como está.', 'left' => $done['left']];
                }
                /** @var array{topics: list<array<string, mixed>>, before: list<array{skill_id: string, prerequisite_skill_id: string}>, questions: list<array{question: array<string, mixed>, version: array<string, mixed>, secret: array<string, mixed>}>} $body */
                $added = $banks->unpack($body, null, $teacher, $newId)['added'];
                $same = count($body['questions']) - $added;

                return [...$line, 'done' => true, 'note' => $added === 0 ? 'No había preguntas nuevas.' : ($added === 1 ? 'Pasó 1 pregunta' : "Pasaron $added preguntas").($same === 0 ? '.' : "; $same ya estaban.")];
            });
        } catch (Throwable $e) {
            // Las filas se deshicieron; los archivos copiados hay que quitarlos
            $written === [] || $files->discard($written);

            throw $e;
        }
    }

    /**
     * @param  array{from: string, to: string, teacher_id: string, items: list<array{type: 'COURSE'|'BANK', id: string|null, title: string}>}  $asked
     * @param  list<array{title: string, done: bool, note: string|null, left: list<string>}>  $report
     */
    private function tell(TenantContext $context, array $asked, ?string $owner, array $report): void
    {
        $done = count(array_filter($report, fn (array $r): bool => $r['done']));
        /** @var list<array{string, string|null, bool}> $who */
        $who = [[$asked['from'], $owner, true], [$asked['to'], $asked['teacher_id'], false]];
        foreach ($who as [$tenant, $person, $personal]) {
            $person === null || $context->runForTenant($tenant, Closure::fromCallable(fn () => event(new TransferMoved($this->transferId, $person, 'DONE', $personal, $done, count($report)))));
        }
    }
}
