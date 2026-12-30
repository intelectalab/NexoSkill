<?php

declare(strict_types=1);

namespace App\Modules\Sales\Application;

use App\Modules\Sales\Application\Contracts\PastSales;
use App\Shared\Trend;
use Illuminate\Support\Facades\DB;

/** Cuánto cobró la institución. Solo cuenta lo confirmado y no anulado, con lo que pagaron las empresas. */
final class Takings implements PastSales
{
    public function hasSold(): bool
    {
        return array_any(['sales_orders', 'sales_company_deals', 'monthly_charges', 'sales_subscriptions'], fn (string $table): bool => DB::table($table)->exists());
    }

    /** @return array<string, mixed> los montos, en la moneda de la institución */
    public function show(int $days): array
    {
        $trend = Trend::of($days);
        $since = $trend->since()->toIso8601String();
        $start = $trend->start();
        $today = now($trend->zone)->toDateString();

        $paid = DB::select("select paid_at as at, total as value, method from sales_orders where status = 'PAID' and paid_at >= ?
            union all select paid_at, total, method from sales_company_dues where status = 'PAID' and paid_at >= ?", [$since, $since]);

        $methods = [];
        foreach ($paid as $row) {
            if ($start->lessThanOrEqualTo($row->at)) {
                $methods[$row->method] = ($methods[$row->method] ?? 0) + (float) $row->value;
            }
        }
        arsort($methods);

        /** @var list<object{title: string, total: int}> $products */
        $products = DB::select("select title, count(*) as total from (
                select coalesce(o.bundle_title, i.title) as title, coalesce(o.plan_id, o.id) as sale from sales_orders o join sales_order_items i on i.order_id = o.id
                where o.status = 'PAID' and o.paid_at >= :start group by 1, 2
            ) x group by title order by total desc, title limit 6", ['start' => $start->toIso8601String()]);
        $late = DB::selectOne("select count(*) as total, coalesce(sum(total), 0) as amount from (
                select total from sales_orders where status = 'PENDING' and due_on < ? union all select total from sales_company_dues where status = 'PENDING' and due_on < ?
            ) x", [$today, $today]);
        $subscribers = DB::selectOne("select count(*) filter (where renews_on >= :today) as paying, coalesce(sum(price) filter (where not cancelling), 0) as monthly, count(*) filter (where renews_on < :today2) as late from sales_subscriptions where status = 'ACTIVE'", ['today' => $today, 'today2' => $today]);

        return [
            'income' => $trend->show($paid),
            'waiting' => DB::table('sales_orders')->where('status', 'REVIEW')->count(),
            'late' => ['orders' => (int) $late->total, 'amount' => (float) $late->amount],
            'methods' => array_map(fn (string $m): array => ['method' => $m, 'amount' => round($methods[$m], 2)], array_keys($methods)),
            'products' => array_map(fn ($p): array => ['title' => $p->title, 'sales' => (int) $p->total], $products),
            'subscribers' => ['paying' => (int) $subscribers->paying, 'monthly' => (float) $subscribers->monthly, 'late' => (int) $subscribers->late,
                'plans' => DB::table('sales_subscriptions')->where('status', 'ACTIVE')->groupBy('title')->selectRaw('title, count(*)::int as people')->orderByDesc('people')->orderBy('title')->limit(6)->get()->all()],
        ];
    }
}
