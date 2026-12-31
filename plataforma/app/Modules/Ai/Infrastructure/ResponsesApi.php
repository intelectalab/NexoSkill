<?php

declare(strict_types=1);

namespace App\Modules\Ai\Infrastructure;

use App\Modules\Ai\Application\Account;
use App\Modules\Ai\Application\AiFailed;
use App\Modules\Ai\Application\Answer;
use App\Modules\Ai\Application\Ask;
use App\Modules\Ai\Application\Spent;
use App\Modules\Ai\Domain\AccountProblem;
use App\Modules\Ai\Domain\Vendor;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use JsonException;
use SensitiveParameter;

/** `POST /responses`: la forma de pedir que comparten OpenAI y DeepSeek. Lo que cambia entre ellos lo dice cada uno. */
final readonly class ResponsesApi
{
    /** Segundos por intento, como con los demás. */
    private const int WAIT = 150;

    private const int LONG_WAIT = 600;

    /** Lo que piensan cuenta en el mismo límite que lo que escriben: sin holgura, la respuesta sale cortada. */
    private const int THINKING = 16000;

    /** @param array<string, mixed> $extra lo que solo entiende ese proveedor */
    public function __construct(private Vendor $vendor, private string $url, private array $extra = []) {}

    /** @throws AiFailed si no contestó */
    public function tryKey(#[SensitiveParameter] string $key): ?AccountProblem
    {
        $answer = $this->send($key, ['model' => $this->vendor->model('WRITE'), 'input' => 'Hola', 'max_output_tokens' => 16, 'reasoning' => ['effort' => 'low']], false);

        return $answer->successful() ? null : self::problem($answer) ?? throw new AiFailed('El proveedor de IA no contestó: '.$answer->status());
    }

    /**
     * @param  list<array<string, string>>  $file  el archivo, como lo recibe ese proveedor
     * @param  array<string, mixed>  $format
     *
     * @throws AiFailed
     */
    public function ask(Ask $ask, Account $account, string $effort, array $file, array $format = []): Answer
    {
        $answer = $this->send($account->key, [
            'model' => $this->vendor->model($ask->task),
            'instructions' => $ask->system,
            'input' => [['role' => 'user', 'content' => [...$file, ['type' => 'input_text', 'text' => $ask->text]]]],
            'max_output_tokens' => $ask->maxTokens + self::THINKING,
            'reasoning' => ['effort' => $effort],
            'text' => ['format' => ['type' => 'json_schema', 'name' => 'respuesta', 'schema' => $ask->schema, ...$format]],
        ], $ask->task === 'READ');
        if (! $answer->successful()) {
            // Sin el cuerpo: puede repetir material del docente
            throw new AiFailed('El proveedor de IA no contestó: '.$answer->status(), say: $account->isOwn ? self::problem($answer)?->said() : null);
        }
        $spent = $this->spent($answer, $ask);
        [$text, $refused] = self::text($answer);
        if ($refused || $answer->json('status') !== 'completed') {
            $why = $answer->json('incomplete_details.reason');
            $refused = $refused || $why === 'content_filter';
            throw new AiFailed('La respuesta de la IA no sirve: '.($refused ? 'no quiso' : (is_string($why) ? $why : 'sin terminar')), $spent, $refused);
        }
        try {
            $data = json_decode($text, true, 64, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw new AiFailed('La respuesta de la IA llegó vacía o cortada', $spent);
        }
        $needs = $ask->schema['required'] ?? [];

        return is_array($data) && array_diff(is_array($needs) ? $needs : [], array_keys($data)) === [] ? new Answer($data, $spent)
            : throw new AiFailed('La respuesta de la IA no tiene la forma pedida', $spent);
    }

    /**
     * @param  array<string, mixed>  $body
     *
     * @throws AiFailed
     */
    private function send(#[SensitiveParameter] string $key, array $body, bool $isLong): Response
    {
        for ($left = $isLong ? 0 : 1; ; $left--) {
            try {
                $answer = Http::withToken($key)->withoutRedirecting()->acceptJson()->connectTimeout(10)->timeout($isLong ? self::LONG_WAIT : self::WAIT)->post("{$this->url}/responses", [...$body, ...$this->extra]);
                if ($left === 0 || ! $answer->serverError()) {
                    return $answer;
                }
            } catch (ConnectionException $e) {
                $left > 0 || throw new AiFailed('El proveedor de IA no contestó: '.$e::class);
            }
        }
    }

    /** @return array{string, bool} lo que escribió, y si se negó */
    private static function text(Response $answer): array
    {
        $text = '';
        $output = $answer->json('output');
        foreach (is_array($output) ? $output : [] as $item) {
            foreach (is_array($item) && ($item['type'] ?? '') === 'message' && is_array($item['content'] ?? null) ? $item['content'] : [] as $part) {
                if (($part['type'] ?? '') === 'refusal') {
                    return ['', true];
                }
                $text .= ($part['type'] ?? '') === 'output_text' && is_string($part['text'] ?? null) ? $part['text'] : '';
            }
        }

        return [$text, false];
    }

    private static function problem(Response $answer): ?AccountProblem
    {
        return AccountProblem::from($answer->status(), $answer->body());
    }

    private function spent(Response $answer, Ask $ask): Spent
    {
        $count = function (string $of) use ($answer): int {
            $n = $answer->json("usage.$of");

            return is_int($n) ? $n : 0;
        };
        $answered = $answer->json('model');
        $model = is_string($answered) && $answered !== '' ? $answered : $this->vendor->model($ask->task);
        [$in, $out, $again] = $this->vendor->price($model);
        // Lo repetido y lo que se guarda para repetir ya están dentro de lo que entra; guardarlo cuesta un cuarto más
        [$all, $cached, $kept, $written] = [$count('input_tokens'), $count('input_tokens_details.cached_tokens'), $count('input_tokens_details.cache_write_tokens'), $count('output_tokens')];

        return new Spent($model, $all, $written, (($all - $cached) * $in + $cached * $again + $kept * $in * 0.25 + $written * $out) / 1_000_000);
    }
}
