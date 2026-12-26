<?php

declare(strict_types=1);

namespace App\Modules\Rewards;

use App\Modules\Assessment\Domain\Events\GradeChanged;
use App\Modules\Courses\Domain\Events\WorkFinished;
use App\Modules\Practice\Domain\Events\ErrorCorrected;
use App\Modules\Practice\Domain\Events\LevelMastered;
use App\Modules\Questions\Domain\Events\AnswersGraded;
use App\Modules\Rewards\Application\WhenSomeoneAdvances;
use App\Modules\Rewards\Http\ManageController;
use App\Modules\Rewards\Http\RewardController;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

/** Puntos, retos con premio e insignias. Las preguntas de un reto las entrega y corrige Questions. */
final class RewardsServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        foreach ([WorkFinished::class, GradeChanged::class, AnswersGraded::class, LevelMastered::class, ErrorCorrected::class] as $event) {
            Event::listen($event, [WhenSomeoneAdvances::class, 'handle']);
        }

        Route::prefix('api/v1')->middleware(['institution', 'person:STUDENT'])->group(function (): void {
            Route::get('rewards', [RewardController::class, 'show']);
            Route::get('rewards/ranking', [RewardController::class, 'ranking']);
            Route::post('challenges/{challenge}/attempts', [RewardController::class, 'start'])->whereUuid('challenge');
            Route::prefix('challenge-attempts/{attempt}')->whereUuid(['attempt', 'question'])->group(function (): void {
                Route::get('/', [RewardController::class, 'attempt']);
                Route::post('questions/{question}', [RewardController::class, 'answer']);
                Route::post('finish', [RewardController::class, 'finish']);
            });
        });

        Route::prefix('api/v1')->middleware(['institution', 'person:TEACHER,COORDINATOR'])->group(function (): void {
            Route::get('rewards/manage', [ManageController::class, 'show']);
            Route::post('challenges', [ManageController::class, 'storeChallenge'])->middleware('may:rewards.manage');
            Route::prefix('challenges/{challenge}')->whereUuid('challenge')->group(function (): void {
                Route::put('/', [ManageController::class, 'updateChallenge'])->middleware('may:rewards.manage');
                Route::delete('/', [ManageController::class, 'removeChallenge'])->middleware('may:rewards.manage');
                Route::post('publish', [ManageController::class, 'publishChallenge'])->middleware('may:rewards.manage');
            });
            Route::post('badges', [ManageController::class, 'storeBadge'])->middleware('may:rewards.manage');
            Route::put('badges/{badge}', [ManageController::class, 'updateBadge'])->whereUuid('badge')->middleware('may:rewards.manage');
            Route::delete('badges/{badge}', [ManageController::class, 'removeBadge'])->whereUuid('badge')->middleware('may:rewards.manage');
        });
    }
}
