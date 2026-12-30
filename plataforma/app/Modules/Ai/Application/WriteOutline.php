<?php

declare(strict_types=1);

namespace App\Modules\Ai\Application;

use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Throwable;

/** Propone los temas de un curso. Todavía no escribe nada. */
final class WriteOutline implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $timeout = 840;

    public int $tries = 1;

    public function __construct(public readonly string $tenantId, public readonly string $userId, public readonly string $jobId, public readonly string $title, public readonly CourseBrief $brief)
    {
        $this->onConnection(config()->string('queue.long'));
        $this->onQueue('ai');
    }

    public function handle(TenantContext $context, AiProvider $provider, Credits $credits): void
    {
        $context->runForTenant($this->tenantId, fn () => $context->elevate(function () use ($provider, $credits): void {
            $draft = DB::table('ai_course_drafts')->where('outline_job_id', $this->jobId)->value('id');
            if ($draft === null) {
                $credits->settle($this->jobId, [], null, WriteQuestions::FAILED);

                return;
            }
            $text = ['type' => 'string'];
            try {
                $answer = $provider->ask(new Ask('WRITE', Prompts::outline($this->brief->story, Place::here()), Prompts::outlineOrder($this->title, $this->brief), QuestionShapes::object([
                    'summary' => $text, 'topics' => ['type' => 'array', 'items' => QuestionShapes::object(['title' => $text, 'aim' => $text])],
                ])));
            } catch (AiFailed $e) {
                $e->spent && $credits->note($this->jobId, 'WRITE', $e->spent, Prompts::VERSION);
                report($e);
                $credits->settle($this->jobId, [], null, $e->refused ? WriteQuestions::REFUSED : WriteQuestions::FAILED);

                return;
            }
            $credits->note($this->jobId, 'WRITE', $answer->spent, Prompts::VERSION);
            $topics = [];
            foreach (is_array($answer->data['topics'] ?? null) ? $answer->data['topics'] : [] as $t) {
                if (is_array($t) && ($title = Prose::line($t['title'] ?? null, 140)) !== '') {
                    $topics[] = ['title' => $title, 'aim' => Prose::line($t['aim'] ?? null, 200)];
                }
            }
            $topics = array_slice($topics, 0, CourseDrafts::TOPICS);
            if ($topics === []) {
                $credits->settle($this->jobId, [], null, WriteQuestions::FAILED);

                return;
            }
            DB::transaction(function () use ($credits, $draft, $topics, $answer): void {
                DB::table('ai_course_drafts')->where('id', $draft)->update(['summary' => Prose::line($answer->data['summary'] ?? null, 300)]);
                DB::table('ai_course_draft_topics')->insert(array_map(fn (array $t, int $i): array => ['tenant_id' => $this->tenantId, 'draft_id' => $draft, 'position' => $i + 1, ...$t], $topics, array_keys($topics)));
                $credits->settle($this->jobId, ['OUTLINE' => 1], null);
            });
        }));
    }

    public function failed(?Throwable $e): void
    {
        app(TenantContext::class)->runForTenant($this->tenantId, fn () => app(Credits::class)->settle($this->jobId, [], null, WriteQuestions::FAILED));
    }
}
