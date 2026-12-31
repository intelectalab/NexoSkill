<?php

declare(strict_types=1);

namespace App\Modules\Ai\Infrastructure;

use App\Modules\Ai\Application\Account;
use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Answer;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Attachment;
use App\Modules\Ai\Domain\AccountProblem;
use App\Modules\Ai\Domain\Vendor;
use LogicException;
use SensitiveParameter;

/** La API de DeepSeek. No recibe un PDF dentro del pedido: solo fotos, y solo su modelo que ve. */
final readonly class DeepSeekProvider implements AiProvider
{
    public const string NO_PDF = 'La IA que se usa aquí, de DeepSeek, no lee PDF. Sube fotos de sus páginas o un Word.';

    private const string NO_PHOTO = 'La IA que se usa aquí, de DeepSeek, no lee fotos. Sube un Word con el texto.';

    private const string SEES = 'deepseek-flash';

    private ResponsesApi $api;

    public function __construct(private Accounts $accounts, private ?Account $account = null)
    {
        $this->api = new ResponsesApi(Vendor::DeepSeek, 'https://api.deepseek.com');
    }

    public function isOpen(): bool
    {
        return $this->accounts->isOpen();
    }

    public function for(string $jobId): self
    {
        return new self($this->accounts, $this->accounts->of($jobId, Vendor::DeepSeek));
    }

    public function tryKey(#[SensitiveParameter] string $key): ?AccountProblem
    {
        return $this->api->tryKey($key);
    }

    public function ask(Ask $ask): Answer
    {
        // No tiene esfuerzo medio: el alto es solo para comprobar
        return $this->api->ask($ask, $this->account ?? throw new LogicException('Primero se dice para qué pedido es.'), $ask->task === 'CHECK' ? 'high' : 'low', self::file($ask->file));
    }

    /** @return list<array<string, string>> */
    private static function file(?Attachment $file): array
    {
        return match (true) {
            $file === null => [],
            $file->mime === 'application/pdf' => throw new AiFailed('DeepSeek no lee PDF', say: self::NO_PDF),
            Vendor::DeepSeek->model('READ') !== self::SEES => throw new AiFailed('Ese modelo de DeepSeek no lee fotos', say: self::NO_PHOTO),
            default => [['type' => 'input_image', 'image_url' => "data:{$file->mime};base64,".base64_encode($file->bytes)]],
        };
    }
}
