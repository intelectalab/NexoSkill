<?php

declare(strict_types=1);

namespace App\Modules\Ai\Infrastructure;

use App\Modules\Ai\Application\Account;
use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Answer;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Attachment;
use App\Modules\Ai\Domain\AccountProblem;
use App\Modules\Ai\Domain\Vendor;
use LogicException;
use SensitiveParameter;

/** La API de OpenAI. */
final readonly class OpenAiProvider implements AiProvider
{
    private ResponsesApi $api;

    public function __construct(private Accounts $accounts, private ?Account $account = null)
    {
        // Sin guardar nada allá: puede llevar material del docente
        $this->api = new ResponsesApi(Vendor::OpenAi, 'https://api.openai.com/v1', ['store' => false]);
    }

    public function isOpen(): bool
    {
        return $this->accounts->isOpen();
    }

    public function for(string $jobId): self
    {
        return new self($this->accounts, $this->accounts->of($jobId, Vendor::OpenAi));
    }

    public function tryKey(#[SensitiveParameter] string $key): ?AccountProblem
    {
        return $this->api->tryKey($key);
    }

    public function ask(Ask $ask): Answer
    {
        return $this->api->ask($ask, $this->account ?? throw new LogicException('Primero se dice para qué pedido es.'), $ask->task === 'TUTOR' ? 'low' : 'medium', self::file($ask->file), ['strict' => true]);
    }

    /** @return list<array<string, string>> */
    private static function file(?Attachment $file): array
    {
        if ($file === null) {
            return [];
        }
        $data = "data:{$file->mime};base64,".base64_encode($file->bytes);

        return [$file->mime === 'application/pdf' ? ['type' => 'input_file', 'filename' => 'examen.pdf', 'file_data' => $data] : ['type' => 'input_image', 'image_url' => $data, 'detail' => 'high']];
    }
}
