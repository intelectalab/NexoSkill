<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use App\Modules\Questions\Domain\Events\FilesRead;
use App\Shared\Files\UnreadableFile;
use App\Shared\Tenancy\TenantContext;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use stdClass;
use Throwable;

/**
 * Los archivos de preguntas que se leen en segundo plano. Cada quien ve los suyos: eso lo decide la base.
 * El archivo y lo leído se borran al guardar las preguntas, al empezar de nuevo o a los siete días.
 */
final readonly class Readings
{
    /** Cuántos puede tener alguien sin guardar en un banco. */
    private const int MOST = 100;

    private const int KEEP_DAYS = 7;

    /** Segundos que se espera a que lo vea en su pantalla. */
    private const int WATCHING = 30;

    private const string FOLDER = 'lectura-preguntas';

    private const string FAILED = 'No se pudo leer. Súbelo otra vez.';

    public function __construct(private TenantContext $context) {}

    public function add(string $bankId, UploadedFile $file, string $batchId, int $size): string
    {
        $mine = DB::table('question_readings')->where('bank_id', $bankId)->where('user_id', $this->context->userId())->count();
        if ($mine >= self::MOST) {
            throw ValidationException::withMessages(['file' => 'Ya tienes '.self::MOST.' archivos por revisar. Guárdalos o empieza de nuevo, y sube los demás.']);
        }
        $id = (string) Str::uuid7();
        $tenant = (string) $this->context->tenantId();
        $extension = mb_strtolower($file->getClientOriginalExtension());
        self::disk()->putFileAs("$tenant/".self::FOLDER, $file, $id);
        try {
            DB::table('question_readings')->insert([
                'id' => $id, 'tenant_id' => $tenant, 'bank_id' => $bankId, 'user_id' => $this->context->userId(), 'batch_id' => $batchId, 'batch_size' => $size,
                'name' => Str::limit($file->getClientOriginalName(), 200, ''), // Un JSON es un texto: el lector lo reconoce por dentro
                'extension' => $extension === 'json' ? 'txt' : $extension,
            ]);
            dispatch(new ReadQuestionFile($tenant, $id));
        } catch (Throwable $e) {
            $this->erase([$id]);
            throw $e;
        }

        return $id;
    }

    /** @return list<array{id: string, name: string, state: string, problem: string|null}> */
    public function of(string $bankId): array
    {
        return array_values(DB::table('question_readings')->where('bank_id', $bankId)->where('user_id', $this->context->userId())->orderBy('created_at')->orderBy('id')->get()
            ->map(fn (stdClass $r): array => ['id' => (string) $r->id, 'name' => (string) $r->name, 'state' => (string) $r->status, 'problem' => $r->problem === null ? null : (string) $r->problem])->all());
    }

    /** @return string lo que se leyó, tal como lo devuelve el importador */
    public function result(string $id): string
    {
        $found = DB::table('question_readings')->where('id', $id)->where('user_id', $this->context->userId())->where('status', 'READ')->update(['seen_at' => now()]);
        $result = $found === 0 ? null : self::disk()->get($this->path($id).'.json');

        return $result ?? abort(404);
    }

    /** Los que no se pudieron leer: se ven en la lista misma. */
    public function seen(string $bankId): void
    {
        DB::table('question_readings')->where('bank_id', $bankId)->where('user_id', $this->context->userId())->where('status', 'FAILED')->whereNull('seen_at')->update(['seen_at' => now()]);
    }

    /** @return array{name: string, extension: string, bytes: string} */
    public function file(string $bankId, string $id): array
    {
        $row = DB::table('question_readings')->where('id', $id)->where('bank_id', $bankId)->where('user_id', $this->context->userId())->first(['name', 'extension']);
        $bytes = $row === null ? null : self::disk()->get($this->path($id));

        return $row === null || $bytes === null ? abort(404) : ['name' => $row->name, 'extension' => $row->extension, 'bytes' => $bytes];
    }

    /**
     * Abre el archivo que espera en el disco.
     *
     * @return list<Found>
     *
     * @throws UnreadableFile
     */
    public static function open(string $bytes, string $extension): array
    {
        $path = (string) tempnam(sys_get_temp_dir(), 'lectura');
        try {
            file_put_contents($path, $bytes);

            return ImportQuestions::open($path, $extension);
        } finally {
            @unlink($path);
        }
    }

    /** @param list<string> $ids */
    public function forget(string $bankId, array $ids): void
    {
        $mine = DB::table('question_readings')->where('bank_id', $bankId)->where('user_id', $this->context->userId())->whereIn('id', $ids)->pluck('id')->all();
        $this->erase(array_values(array_map(strval(...), $mine)));
    }

    /** Corre en la cola, con permiso del servidor. */
    public function read(string $id, ImportQuestions $import): void
    {
        $row = DB::table('question_readings')->where('id', $id)->where('status', 'WAITING')->first();
        if ($row === null) {
            return;
        }
        try {
            $bytes = self::disk()->get($this->path($id)) ?? throw new UnreadableFile(self::FAILED);
            $result = $import($row->bank_id, self::open($bytes, $row->extension), new Wanted(topic: self::topicOf($row->name), source: $row->name));
            self::disk()->put($this->path($id).'.json', json_encode($result, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
            $this->finish($id, null);
        } catch (UnreadableFile $e) {
            $this->finish($id, $e->getMessage());
        }
    }

    public function fail(string $id): void
    {
        $this->finish($id, self::FAILED);
    }

    private function finish(string $id, ?string $problem): void
    {
        DB::table('question_readings')->where('id', $id)->where('status', 'WAITING')->update([
            'status' => $problem === null ? 'READ' : 'FAILED', 'problem' => $problem === null ? null : Str::limit($problem, 490), 'finished_at' => now(),
        ]);
        $batch = DB::table('question_readings')->where('id', $id)->value('batch_id');
        if ($batch !== null) {
            // Quien sigue en la pantalla ya lo ve: se espera un momento antes de avisar
            dispatch(new TellFilesRead((string) $this->context->tenantId(), (string) $batch))->delay(now()->addSeconds(self::WATCHING + 10));
        }
    }

    /**
     * Avisa una vez, cuando ya no falta ninguno.
     *
     * @param  bool  $anyway  aunque falten por subir: cerró la página a la mitad
     */
    public function tell(string $batchId, bool $anyway = false): void
    {
        DB::transaction(function () use ($batchId, $anyway): void {
            $rows = DB::table('question_readings')->where('batch_id', $batchId)->lockForUpdate()->get();
            $first = $rows->first();
            if ($first === null || $rows->contains('status', 'WAITING') || (! $anyway && $rows->count() < $first->batch_size)
                // El último recién terminó: quizá lo está viendo. Su propio aviso llega después
                || now()->subSeconds(self::WATCHING)->lt($rows->max('finished_at'))
                || $rows->every(fn (stdClass $r): bool => $r->seen_at !== null) || $rows->contains(fn (stdClass $r): bool => $r->told_at !== null)) {
                return;
            }
            DB::table('question_readings')->where('batch_id', $batchId)->update(['told_at' => now()]);
            $course = DB::table('question_banks')->where('id', $first->bank_id)->value('course_id');
            event(new FilesRead($first->user_id, $course, $batchId, $rows->where('status', 'READ')->count(), $rows->where('status', 'FAILED')->count()));
        });
    }

    /** Lo que se quedó a medias o nadie guardó. */
    public function tend(): void
    {
        foreach (DB::table('question_readings')->where('status', 'WAITING')->where('created_at', '<', now()->subHours(2))->pluck('id') as $id) {
            $this->fail((string) $id);
        }
        $quiet = DB::table('question_readings')->whereNull('told_at')->groupBy('batch_id')->havingRaw('max(created_at) < ?', [now()->subMinutes(10)])->pluck('batch_id');
        foreach ($quiet as $batch) {
            $this->tell((string) $batch, anyway: true);
        }
        $old = DB::table('question_readings')->where('created_at', '<', now()->subDays(self::KEEP_DAYS))->pluck('id')->all();
        $this->erase(array_values(array_map(strval(...), $old)));
    }

    /** El nombre del archivo, propuesto como tema. */
    public static function topicOf(string $name): string
    {
        return Str::limit(Str::squish(strtr(pathinfo($name, PATHINFO_FILENAME), '_', ' ')), 150, '') ?: 'Importadas';
    }

    /** @param list<string> $ids */
    private function erase(array $ids): void
    {
        if ($ids === []) {
            return;
        }
        DB::table('question_readings')->whereIn('id', $ids)->delete();
        self::disk()->delete([...array_map($this->path(...), $ids), ...array_map(fn (string $id): string => $this->path($id).'.json', $ids)]);
    }

    private function path(string $id): string
    {
        return $this->context->tenantId().'/'.self::FOLDER."/$id";
    }

    private static function disk(): Filesystem
    {
        return Storage::disk(config()->string('filesystems.files_disk'));
    }
}
