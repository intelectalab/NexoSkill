<?php

declare(strict_types=1);

namespace App\Modules\Platform\Http;

use App\Shared\Complaints\ComplaintBook;
use App\Shared\Complaints\ComplaintLetter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

/** El Libro de Reclamaciones de NexoSkill, para quien contrató la plataforma. */
final readonly class ComplaintController
{
    private const string COLOR = '#334155';

    public function store(Request $request): JsonResponse
    {
        $sheet = self::book()->record(ComplaintBook::read($request), 'America/Lima');
        $this->send($sheet);

        return new JsonResponse(['data' => $sheet], 201);
    }

    public function index(Request $request): JsonResponse
    {
        return new JsonResponse(self::book()->page($request->boolean('answered')));
    }

    public function answer(Request $request, string $complaint): JsonResponse
    {
        $sheet = self::book()->answer($complaint, ComplaintBook::readAnswer($request), PlatformAdminId::of($request));
        $this->send($sheet);

        return new JsonResponse(['data' => $sheet]);
    }

    /** @param array<string, mixed> $sheet */
    private function send(array $sheet): void
    {
        Mail::to((string) $sheet['email'])->queue(new ComplaintLetter($sheet, 'NexoSkill', self::COLOR));
    }

    private static function book(): ComplaintBook
    {
        return new ComplaintBook(DB::connection('pgsql_platform'), 'platform_complaints');
    }
}
