<?php

declare(strict_types=1);

use App\Modules\Platform\Http\WatchRequest;
use App\Shared\Tenancy\InstitutionPath;
use App\Shared\Text\CleanText;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

// Cada módulo registra sus propias rutas y tareas en su ServiceProvider.
return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(commands: __DIR__.'/../routes/console.php', health: '/up')
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend([WatchRequest::class, InstitutionPath::class]);
        $middleware->append(CleanText::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(fn (Request $request): bool => $request->is('api/*') || $request->expectsJson());
    })->create();
