<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Courses\Application\Contracts\CourseDirectory;
use App\Modules\Courses\Domain\Events\EnrolledByHand;
use App\Modules\Courses\Domain\Events\StudentRemoved;
use App\Modules\Sales\Domain\Product;
use Illuminate\Validation\ValidationException;

/** Matricular a mano no perdona el pago: en un curso que se vende por módulos se crean sus cuotas, salvo que se diga otra cosa. */
final readonly class WhenEnrolledByHand
{
    public function __construct(private CourseSale $sale, private ModuleOffers $modules, private CourseDirectory $courses, private Orders $orders) {}

    public function entered(EnrolledByHand $event): void
    {
        $id = $event->courseId;
        $plan = ($this->sale->inParts([$id])[$id] ?? null) === 'MODULES' ? $this->modules->plan($id) : null;
        if ($plan === null) {
            return;
        }
        if (in_array($event->pay->charge, ['PAID', 'UNTIL'], true) && ! in_array($event->pay->method, PayMethods::all(), true)) {
            throw ValidationException::withMessages(['method' => 'Elige cómo pagó.']);
        }
        if ($event->pay->paid > count($plan->amounts)) {
            throw ValidationException::withMessages(['paid' => 'Este curso no tiene tantas cuotas.']);
        }
        $title = $this->courses->titles([$id])[$id] ?? '';
        $this->orders->enterByHand(new Product($id, false, $title, [$id => $title], $plan->total(), count($plan->amounts), $plan), $event->studentIds, $event->pay, $event->startsOn);
    }

    public function left(StudentRemoved $event): void
    {
        $this->orders->leftByHand($event->courseId, $event->studentId);
    }
}
