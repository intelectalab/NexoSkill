<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Modules\Ai\Domain\Events\CourseWritten;
use App\Modules\Questions\Application\Contracts\WrittenQuestions;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Escribe un tema de un curso: su lección y sus preguntas. Si falla, los demás siguen y este no se cobra. */
final class WriteTopic implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $timeout = 840;

    public int $tries = 1;

    /** @param array{title: string, aim: string, number: int, others: list<string>} $topic */
    public function __construct(public readonly string $tenantId, public readonly string $userId, public readonly string $jobId, public readonly string $draftId, public readonly string $title, public readonly array $topic, public readonly CourseBrief $brief)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public function handle(TenantContext $context, AiProvider $provider, Credits $credits, WrittenQuestions $bank, CheckQuestions $check): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($provider, $credits, $bank, $check): void {
            // Lo descartó mientras esperaba su turno: no se escribe ni se cobra
            if (DB::table('ai_course_draft_topics')->where('job_id', $this->jobId)->doesntExist()) {
                $credits->settle($this->jobId, [], null, WriteQuestions::FAILED);

                return;
            }
            $this->write($provider, $credits, $bank, $check);
            $this->tell();
        }));
    }

    private function write(AiProvider $provider, Credits $credits, WrittenQuestions $bank, CheckQuestions $check): void
    {
        $most = $this->brief->questions;
        try {
            $answer = $provider->ask(new Ask('WRITE', Prompts::topic($this->brief, Place::here()), Prompts::topicOrder($this->title, $this->topic, $this->brief),
                QuestionShapes::object(['text' => ['type' => 'string'], ...($most > 0 ? ['questions' => QuestionShapes::list(CourseBrief::KINDS)] : [])])));
        } catch (AiFailed $e) {
            $e->spent && $credits->note($this->jobId, 'WRITE', $e->spent, Prompts::VERSION);
            report($e);
            $credits->settle($this->jobId, [], null, $e->refused ? WriteQuestions::REFUSED : WriteQuestions::FAILED);

            return;
        }
        $credits->note($this->jobId, 'WRITE', $answer->spent, Prompts::VERSION);
        $text = Prose::read($answer->data['text'] ?? null);
        if ($text === null) {
            $credits->settle($this->jobId, [], null, WriteQuestions::FAILED);

            return;
        }

        $raw = QuestionShapes::raw($answer->data, CourseBrief::KINDS, $most);
        $written = QuestionShapes::read($answer->data, CourseBrief::KINDS, $most);
        $good = [];
        foreach ($bank->check($written)['ready'] as $ready) {
            $good[(int) $ready['number']] = $written[(int) $ready['number'] - 1];
        }
        $doubts = $good === [] ? [] : $check($this->jobId, $good);
        $credits->settle($this->jobId, [$this->brief->length => 1, ...($good === [] ? [] : ['QUESTION' => count($good)])], [
            'text' => $text, 'discarded' => count($written) - count($good), 'checked' => $doubts !== null,
            'questions' => array_map(fn (int $n): array => ['raw' => $raw[$n - 1], 'doubt' => $doubts[$n] ?? null], array_keys($good)),
        ]);
    }

    /** A quien lo pidió, cuando ya no queda ningún tema escribiéndose. */
    private function tell(): void
    {
        $jobs = DB::table('ai_course_draft_topics as t')->join('ai_jobs as j', 'j.id', '=', 't.job_id')->where('t.draft_id', $this->draftId)->get(['j.id', 'j.status', DB::raw('j.result_json is not null as written')]);
        if ($jobs->isNotEmpty() && $jobs->doesntContain('status', 'RESERVED')) {
            event(new CourseWritten($this->userId, $this->title, $jobs->where('written', true)->count(), $jobs->count(), (string) $jobs->max('id')));
        }
    }

    public function failed(?Throwable $e): void
    {
        app(TenantContext::class)->runForTenant($this->tenantId, function (): void {
            app(Credits::class)->settle($this->jobId, [], null, WriteQuestions::FAILED);
            app(TenantContext::class)->elevate($this->tell(...));
        });
    }
}
