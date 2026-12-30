<?php

declare(strict_types=1);

namespace App\Modules\Ai\Infrastructure;

use Anthropic\Beta\Messages\BetaBase64ImageSource;
use Anthropic\Beta\Messages\BetaBase64PDFSource;
use Anthropic\Beta\Messages\BetaImageBlockParam;
use Anthropic\Beta\Messages\BetaRequestDocumentBlock;
use Anthropic\Beta\Messages\BetaTextBlock;
use Anthropic\Beta\Messages\BetaTextBlockParam;
use Anthropic\Beta\Messages\BetaUsage;
use Anthropic\Client;
use Anthropic\Core\Exceptions\APIException;
use App\Modules\Ai\Application\Account;
use App\Modules\Ai\Application\Accounts;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\AiProvider;
use App\Modules\Ai\Application\Answer;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Spent;
use App\Modules\Ai\Domain\AccountProblem;
use GuzzleHttp\Client as Http;
use JsonException;
use LogicException;
use SensitiveParameter;

/** La API de Claude, con su paquete oficial. */
final readonly class AnthropicProvider implements AiProvider
{
    /** Segundos por intento. Con un reintento, dos pedidos caben en lo que dura el trabajo. */
    private const float WAIT = 150.0;

    /** Copiar un examen entero tarda más, y va sin reintento. */
    private const float LONG_WAIT = 600.0;

    public function __construct(private Accounts $accounts, private ?Account $account = null) {}

    public function isOpen(): bool
    {
        return $this->accounts->isOpen();
    }

    public function for(string $jobId): self
    {
        return new self($this->accounts, $this->accounts->of($jobId));
    }

    public function tryKey(#[SensitiveParameter] string $key): ?AccountProblem
    {
        try {
            // Que conteste basta: también dice si hay saldo y si puede usar el modelo que escribe
            $this->client($key, false)->beta->messages->create(maxTokens: 16, messages: [['role' => 'user', 'content' => 'Hola']], model: config()->string('services.ai.model'), outputConfig: ['effort' => 'low']);
        } catch (APIException $e) {
            return self::problem($e) ?? throw new AiFailed('El proveedor de IA no contestó: '.$e::class);
        }

        return null;
    }

    public function ask(Ask $ask): Answer
    {
        // Sin decir de quién es el pedido no se paga con ninguna cuenta: la de la plataforma no es la de repuesto
        $account = $this->account ?? throw new LogicException('Primero se dice para qué pedido es.');
        $model = config()->string($ask->task === 'CHECK' ? 'services.ai.check_model' : 'services.ai.model');
        try {
            $message = $this->client($account->key, $ask->task === 'READ')->beta->messages->create(
                maxTokens: $ask->maxTokens,
                messages: [['role' => 'user', 'content' => self::content($ask)]],
                model: $model,
                // Si el modelo se niega por precaución, contesta otro del mismo proveedor
                fallbacks: 'default',
                outputConfig: ['effort' => $ask->task === 'TUTOR' ? 'low' : 'medium', 'format' => ['type' => 'json_schema', 'schema' => $ask->schema]],
                system: $ask->system,
                betas: ['server-side-fallback-2026-07-01'],
            );
        } catch (APIException $e) {
            // Sin el cuerpo del pedido: puede llevar material del docente
            throw new AiFailed('El proveedor de IA no contestó: '.$e::class, say: $account->isOwn ? self::problem($e)?->said() : null);
        }

        $answered = (string) $message->model;
        $spent = new Spent($answered, $message->usage->inputTokens, $message->usage->outputTokens, self::cost($answered, $message->usage));
        $stop = (string) $message->stopReason;
        if ($stop !== 'end_turn') {
            throw new AiFailed("La respuesta de la IA no sirve: $stop", $spent, $stop === 'refusal');
        }
        foreach (array_reverse($message->content) as $block) {
            if ($block instanceof BetaTextBlock) {
                try {
                    $data = json_decode($block->text, true, 64, JSON_THROW_ON_ERROR);
                } catch (JsonException) {
                    break;
                }

                return is_array($data) ? new Answer($data, $spent) : throw new AiFailed('La respuesta de la IA no es un objeto', $spent);
            }
        }
        throw new AiFailed('La respuesta de la IA llegó vacía o cortada', $spent);
    }

    /** @return string|list<BetaImageBlockParam|BetaRequestDocumentBlock|BetaTextBlockParam> */
    private static function content(Ask $ask): string|array
    {
        if ($ask->file === null) {
            return $ask->text;
        }
        $data = base64_encode($ask->file->bytes);

        return [
            $ask->file->mime === 'application/pdf' ? BetaRequestDocumentBlock::with(source: BetaBase64PDFSource::with(data: $data)) : BetaImageBlockParam::with(source: BetaBase64ImageSource::with(data: $data, mediaType: $ask->file->mime)),
            BetaTextBlockParam::with(text: $ask->text),
        ];
    }

    private static function problem(APIException $e): ?AccountProblem
    {
        return AccountProblem::from($e->status, (string) json_encode($e->body, JSON_PARTIAL_OUTPUT_ON_ERROR));
    }

    private function client(#[SensitiveParameter] string $key, bool $isLong): Client
    {
        return new Client(apiKey: $key, requestOptions: ['transporter' => new Http(['timeout' => $isLong ? self::LONG_WAIT : self::WAIT, 'connect_timeout' => 10]), 'maxRetries' => $isLong ? 0 : 1]);
    }

    /** En dólares. De un modelo sin precio anotado se supone el más caro: el tope del día nunca se queda corto. */
    private static function cost(string $model, BetaUsage $usage): float
    {
        /** @var array<string, array{float|int, float|int}> $prices dólares por millón: lo que entra y lo que sale */
        $prices = config()->array('services.ai.prices');
        [$in, $out] = $prices[$model] ?? [max([0, ...array_column($prices, 0)]), max([0, ...array_column($prices, 1)])];

        return ($usage->inputTokens * $in + ($usage->cacheCreationInputTokens ?? 0) * $in * 1.25 + ($usage->cacheReadInputTokens ?? 0) * $in * 0.1 + $usage->outputTokens * $out) / 1_000_000;
    }
}
