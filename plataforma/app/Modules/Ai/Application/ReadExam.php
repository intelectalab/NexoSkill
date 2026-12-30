<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;
use Throwable;

/** Lee un examen que nadie más entiende: un PDF, una foto o un Word sin formato. El archivo se borra al terminar. */
final class ReadExam implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public const string FOLDER = 'ia-lectura';

    private const string NOTHING = 'No encontramos preguntas en ese archivo. No se gastaron créditos.';

    public int $timeout = 840;

    public int $tries = 1;

    /**
     * @param  'application/pdf'|'image/webp'|null  $mime  del archivo que espera en el disco; nulo si lo que hay que leer es `text`
     */
    public function __construct(public readonly string $tenantId, public readonly string $jobId, public readonly ?string $mime, public readonly string $text, public readonly int $most, public readonly bool $lostImages = false)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public static function path(string $tenantId, string $jobId): string
    {
        return "$tenantId/".self::FOLDER."/$jobId";
    }

    public function handle(TenantContext $context, AiProvider $provider, Credits $credits): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($provider, $credits): void {
            try {
                $file = $this->mime === null ? null : new Attachment($this->mime, (string) self::disk()->get(self::path($this->tenantId, $this->jobId)));
                $answer = $provider->ask(new Ask('READ', Prompts::exam($this->most, Place::here()), $file === null ? Prompts::examText($this->text) : 'Copia las preguntas de este examen.', ExamText::schema(), 24000, $file));
            } catch (AiFailed $e) {
                $e->spent && $credits->note($this->jobId, 'READ', $e->spent, Prompts::VERSION);
                report($e);
                $credits->settle($this->jobId, [], null, $e->refused ? WriteQuestions::REFUSED : WriteQuestions::FAILED);

                return;
            } finally {
                $this->forget();
            }
            $credits->note($this->jobId, 'READ', $answer->spent, Prompts::VERSION);
            $exam = ExamText::from($answer->data, $this->most);
            $exam['count'] === 0 ? $credits->settle($this->jobId, [], null, self::NOTHING)
                : $credits->settle($this->jobId, ['QUESTION' => $exam['count']], ['exam' => [...$exam, 'images' => $this->lostImages]]);
        }));
    }

    public function failed(?Throwable $e): void
    {
        $this->forget();
        app(TenantContext::class)->runForTenant($this->tenantId, fn () => app(Credits::class)->settle($this->jobId, [], null, WriteQuestions::FAILED));
    }

    private function forget(): void
    {
        $this->mime === null || self::disk()->delete(self::path($this->tenantId, $this->jobId));
    }

    public static function disk(): Filesystem
    {
        return Storage::disk(config()->string('filesystems.files_disk'));
    }
}
