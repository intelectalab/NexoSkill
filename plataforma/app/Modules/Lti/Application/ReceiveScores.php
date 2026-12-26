<?php

declare(strict_types=1);

namespace App\Modules\Lti\Application;

use App\Modules\Courses\Application\Contracts\CourseProgress;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Las notas que manda una herramienta externa. */
final readonly class ReceiveScores
{
    public const int SECONDS = 3600;

    public function __construct(private TenantContext $context, private TheirKeys $keys, private Signer $signer, private CourseProgress $progress) {}

    /**
     * La herramienta demuestra con su firma que es ella y recibe un permiso de una hora.
     *
     * @return array{token: string, scope: string}|null
     */
    public function permit(string $assertion, string $scope): ?array
    {
        try {
            $said = json_decode(base64_decode(strtr(explode('.', $assertion)[1] ?? '', '-_', '+/'), true) ?: '', true, 8, JSON_THROW_ON_ERROR);
            $id = is_array($said) && is_string($said['iss'] ?? null) && Str::isUuid($said['iss']) ? $said['iss'] : '';
            $tool = $id === '' ? null : $this->context->elevate(fn (): ?object => DB::table('lti_tools')->where('id', $id)->where('status', 'ACTIVE')->whereNotNull('keys_url')->first(['id', 'keys_url']));
            if ($tool === null) {
                return null;
            }
            $claims = $this->keys->read($assertion, $tool->keys_url, $tool->id);
        } catch (Throwable $e) {
            logger()->warning('Herramienta externa: firma rechazada', ['detail' => Str::limit($e->getMessage(), 300)]);

            return null;
        }
        $jti = $claims['jti'] ?? null;
        if (($claims['iss'] ?? null) !== $tool->id || ($claims['sub'] ?? null) !== $tool->id || array_intersect((array) ($claims['aud'] ?? []), [$this->signer->address('token'), $this->signer->home()]) === []
            || ! is_int($claims['exp'] ?? null) || $claims['exp'] > time() + self::SECONDS + 60 || ! is_string($jti) || ! Cache::add($this->key('jti', "{$tool->id} $jti"), true, $claims['exp'] - time() + 120)) {
            return null;
        }
        $given = array_values(array_intersect([OpenTool::SCORE, OpenTool::LINE], explode(' ', $scope)));
        if ($given === []) {
            return null;
        }
        $token = Str::random(64);
        Cache::put($this->key('token', $token), ['tool' => $tool->id, 'scope' => $given], self::SECONDS);

        return ['token' => $token, 'scope' => implode(' ', $given)];
    }

    /** De qué herramienta es el permiso, si alcanza para eso y ese contenido es suyo. */
    public function toolFor(string $token, string $scope, string $item): ?string
    {
        /** @var array{tool: string, scope: list<string>}|null $given */
        $given = $token === '' ? null : Cache::get($this->key('token', $token));

        return $given !== null && in_array($scope, $given['scope'], true) && $this->context->elevate(fn (): bool => DB::table('lti_tools')->where('id', $given['tool'])->where('status', 'ACTIVE')->exists()
            && DB::table('course_activities')->where('id', $item)->where('type', 'EXTERNAL')->where('settings_json->tool_id', $given['tool'])->exists()) ? $given['tool'] : null;
    }

    public function title(string $item): string
    {
        return (string) $this->context->elevate(fn (): mixed => DB::table('course_activities')->where('id', $item)->value('title'));
    }

    /**
     * @param  array{userId: string, timestamp: string, activityProgress: string, gradingProgress: string, scoreGiven?: float|int|null, scoreMaximum?: float|int|null}  $score
     * @return int 200, 404 si esa persona no entró, o 409 si ya hay una más nueva
     */
    public function receive(string $tool, string $item, array $score): int
    {
        $at = Carbon::parse($score['timestamp'])->utc();
        // Un reloj adelantado no puede dejar bloqueadas las que vienen
        $at = $at->isAfter(now()->addMinutes(5)) ? now()->utc() : $at;
        $over = in_array($score['activityProgress'], ['Submitted', 'Completed'], true);
        [$answer, $row] = $this->context->elevate(fn (): array => DB::transaction(function () use ($tool, $item, $score, $at): array {
            $person = Str::isUuid($score['userId']) ? DB::table('lti_tool_people')->where('tool_id', $tool)->where('subject', $score['userId'])->value('user_id') : null;
            $row = $person === null ? null : DB::table('lti_tool_results')->where('activity_id', $item)->where('student_id', $person)->where('tool_id', $tool)->lockForUpdate()->first();
            if ($row === null) {
                return [404, null];
            }
            if ($row->scored_at !== null && Carbon::parse($row->scored_at)->isAfter($at)) {
                return [409, null];
            }
            $max = (float) ($score['scoreMaximum'] ?? 0);
            $final = $score['gradingProgress'] === 'FullyGraded';
            $percent = $final && isset($score['scoreGiven']) && $max > 0 ? round(min(100, max(0, $score['scoreGiven'] / $max * 100)), 2) : null;
            DB::table('lti_tool_results')->where('id', $row->id)->update(['scored_at' => $at->format('Y-m-d H:i:s.uP'), ...match (true) {
                $percent !== null => ['state' => 'DONE', 'percent' => $percent],
                // Mientras se revisa otro intento vale la que ya tenía
                $row->state === 'DONE' && ! $final => [],
                in_array($score['gradingProgress'], ['Pending', 'PendingManual'], true) => ['state' => 'REVIEW', 'percent' => null],
                default => ['state' => 'OPEN', 'percent' => null],
            }]);

            return [200, $row];
        }));
        if ($row !== null && ($over || $score['gradingProgress'] === 'FullyGraded')) {
            $this->progress->complete($row->student_id, $row->course_id, $item);
        }

        return $answer;
    }

    private function key(string $what, string $secret): string
    {
        return "lti:$what:{$this->context->tenantId()}:".hash('sha256', $secret);
    }
}
