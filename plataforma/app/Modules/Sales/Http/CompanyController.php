<?php

declare(strict_types=1);

namespace App\Modules\Sales\Http;

use App\Modules\Sales\Application\Companies;
use App\Modules\Sales\Application\PayMethods;
use App\Modules\Tenancy\Application\Contracts\LocalMoney;
use App\Shared\Money\Country;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

/** Las empresas cliente y los trabajadores que inscriben. */
final readonly class CompanyController
{
    private const array TEXTS = ['name.*' => 'Escribe el nombre de la empresa, en hasta 160 letras.', 'tax_id.*' => 'Escribe el número completo. El RUC tiene 11 números.', 'contact.*' => 'Admite hasta 120 letras.', 'email.*' => 'El correo no es válido.', 'phone.*' => 'Escribe solo números, de 6 a 15.',
        'product_id.*' => 'Elige qué contrata.', 'amount.*' => 'Escribe el monto en números, por ejemplo 1200.50.', 'due_on.*' => 'Elige un día desde hoy.', 'method.*' => 'Elige cómo pagó.', 'reference.*' => 'Admite hasta 40 letras y números.', 'reason.*' => 'Escribe el motivo, en hasta 300 letras.',
        'file.*' => 'Sube un archivo de Excel (.xlsx) o CSV, de hasta 2 MB.', 'signed.*' => 'Confírmalo para subir la lista.', 'students.*' => 'Elige a quiénes inscribir.'];

    private const array WORKERS = ['file' => ['nullable', 'file', 'max:2048', 'extensions:xlsx,csv'], 'signed' => ['exclude_without:file', 'accepted'], 'students' => ['nullable', 'array', 'list', 'max:2000'], 'students.*' => ['uuid'], 'informed' => ['nullable', 'boolean']];

    public function __construct(private Companies $companies) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['q' => ['nullable', 'string', 'max:100'], 'page' => ['nullable', 'integer', 'between:1,100000']]);

        return new JsonResponse($this->companies->page($request->string('q')->squish()->value(), $request->string('sort')->value() === 'contact' ? 'contact' : 'name', $request->boolean('down')));
    }

    public function show(string $company): JsonResponse
    {
        return new JsonResponse(['data' => $this->companies->find($company)]);
    }

    public function store(Request $request): JsonResponse
    {
        return $this->show($this->companies->save(null, ...self::read($request)))->setStatusCode(201);
    }

    public function update(Request $request, string $company): JsonResponse
    {
        return $this->show($this->companies->save($company, ...self::read($request)));
    }

    public function destroy(string $company): Response
    {
        $this->companies->delete($company);

        return new Response(status: 204);
    }

    public function enroll(Request $request, string $company): JsonResponse
    {
        $request->validate([...self::WORKERS, 'product_id' => ['required', 'uuid'], 'bundle' => ['required', 'boolean'], 'modules' => ['nullable', 'boolean'], 'amount' => ['exclude_if:modules,true,1', 'required', 'numeric', 'decimal:0,2', 'between:1,'.LocalMoney::currency()->most() * 100],
            'due_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:yesterday'], 'method' => ['nullable', Rule::in(PayMethods::all())], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $terms = ['product' => $request->string('product_id')->value(), 'bundle' => $request->boolean('bundle'), 'modules' => $request->boolean('modules'), 'total' => $request->string('amount')->value(), 'due_on' => $request->string('due_on')->value() ?: null,
            'method' => $request->string('method')->value() ?: null, 'reference' => self::text($request, 'reference')];

        return $this->result($company, $this->companies->enroll($company, $terms, ...[...self::workers($request), $request->boolean('informed')]));
    }

    public function add(Request $request, string $company, string $deal): JsonResponse
    {
        $request->validate([...self::WORKERS, 'catch_up' => ['nullable', 'boolean']], self::TEXTS);

        return $this->result($company, $this->companies->add($company, $deal, ...[...self::workers($request), $request->boolean('catch_up'), $request->boolean('informed')]));
    }

    public function remove(string $company, string $deal, string $student): JsonResponse
    {
        $this->companies->remove($company, $deal, $student);

        return $this->show($company);
    }

    public function pay(Request $request, string $company, string $deal): JsonResponse
    {
        $request->validate(['method' => ['required', Rule::in(PayMethods::all())], 'reference' => ['nullable', 'string', 'max:40']], self::TEXTS);
        $this->companies->pay($company, $deal, $request->string('method')->value(), self::text($request, 'reference'));

        return $this->show($company);
    }

    public function annul(Request $request, string $company, string $deal): JsonResponse
    {
        $request->validate(['reason' => ['required', 'string', 'max:300']], self::TEXTS);
        $this->companies->annul($company, $deal, $request->string('reason')->squish()->value());

        return $this->show($company);
    }

    /** @param array<string, mixed> $result */
    private function result(string $company, array $result): JsonResponse
    {
        return new JsonResponse(['data' => $this->companies->find($company), 'result' => $result]);
    }

    /** @return array{list<string>, array{path: string, extension: string}|null} */
    private static function workers(Request $request): array
    {
        /** @var list<string> $students */
        $students = $request->input('students') ?? [];
        $file = $request->file('file');

        return [$students, $file instanceof UploadedFile ? ['path' => $file->getPathname(), 'extension' => mb_strtolower($file->getClientOriginalExtension())] : null];
    }

    /** @return array{array{name: string, tax_id: string|null, email: string|null, phone: string|null, phone_country: string|null, written: string|null}, list<array{name: string, job: string|null, email: string|null, phone: string|null, phone_country: string|null, written: string|null}>} la empresa y con quiénes se habla */
    private static function read(Request $request): array
    {
        $digits = fn (mixed $phone): ?string => is_string($phone) ? (preg_replace('/[\s()+-]/', '', $phone) ?: null) : null;
        /** @var list<array<string, mixed>> $rows */
        $rows = array_values(array_filter($request->array('contacts'), is_array(...)));
        // El «+» no se guarda, pero dice de qué país es: se lleva aparte
        $written = fn (mixed $phone): ?string => is_string($phone) ? mb_substr(trim($phone), 0, 30) : null;
        $request->merge(['written' => $written($request->input('phone')), 'tax_id' => preg_replace('/\s+/', '', $request->string('tax_id')->upper()->value()) ?: null, 'phone' => $digits($request->input('phone')),
            'contacts' => array_map(fn (array $c): array => [...$c, 'written' => $written($c['phone'] ?? null), 'phone' => $digits($c['phone'] ?? null)], $rows)]);
        $request->validate(['name' => ['required', 'string', 'max:160'], 'tax_id' => ['nullable', LocalMoney::country() === 'PE' ? 'regex:/^[0-9]{11}$/D' : 'regex:/^[0-9A-Z.-]{5,20}$/D'], 'email' => ['nullable', 'string', 'email', 'max:254'], 'phone' => ['nullable', 'regex:/^[0-9]{6,15}$/D'],
            'phone_country' => ['nullable', Rule::in(Country::codes())], 'contacts.*.phone_country' => ['nullable', Rule::in(Country::codes())], 'contacts' => ['array', 'max:10'], 'contacts.*.name' => ['required', 'string', 'max:120'], 'contacts.*.job' => ['nullable', 'string', 'max:80'], 'contacts.*.email' => ['nullable', 'string', 'email', 'max:254'], 'contacts.*.phone' => ['nullable', 'regex:/^[0-9]{6,15}$/D']],
            ['contacts.max' => 'Admite hasta 10 contactos.', 'contacts.*.name.*' => 'Escribe su nombre, en hasta 120 letras.', 'contacts.*.job.*' => 'Admite hasta 80 letras.', 'contacts.*.email.*' => 'Escribe un correo válido.', 'contacts.*.phone.*' => 'Escribe solo números.', ...self::TEXTS]);
        $contacts = [];
        foreach (array_keys($rows) as $i) {
            $contacts[] = ['name' => $request->string("contacts.$i.name")->squish()->value(), 'job' => self::text($request, "contacts.$i.job"), 'email' => self::text($request, "contacts.$i.email"), 'phone' => self::text($request, "contacts.$i.phone"), 'phone_country' => self::text($request, "contacts.$i.phone_country"), 'written' => self::text($request, "contacts.$i.written")];
        }

        return [['name' => $request->string('name')->squish()->value(), 'tax_id' => self::text($request, 'tax_id'), 'email' => self::text($request, 'email'), 'phone' => self::text($request, 'phone'), 'phone_country' => self::text($request, 'phone_country'), 'written' => self::text($request, 'written')], $contacts];
    }

    private static function text(Request $request, string $field): ?string
    {
        return $request->string($field)->squish()->value() ?: null;
    }
}
