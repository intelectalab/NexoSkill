{{-- Lo que se ve mientras carga la interfaz: la misma cabecera y el mismo título que pinta después (landing/blocks.tsx). --}}
<div class="site bg-surface text-ink @container min-h-dvh font-sans">
    <div class="bg-site-plum min-h-18.5"></div>
    <main>
        @if ($home)
            <section class="bg-site-plum overflow-hidden pt-12.5 text-white @[820px]:pt-14">
                <div class="mx-auto w-full max-w-[73.75rem] px-[max(1.125rem,4cqw)] grid justify-items-center text-center">
                    <h1 class="max-w-[17ch] text-[clamp(2.375rem,5.2cqw,4.25rem)] leading-[1.04] font-bold tracking-[-0.035em] text-balance break-words">{{ $title }}</h1>
                    <p class="text-site-lilac">{{ $description }}</p>
                </div>
            </section>
        @else
            <section class="bg-site-plum pt-12.5 pb-11.5 text-white @[820px]:pt-19 @[820px]:pb-16.5">
                <div class="mx-auto w-full max-w-[73.75rem] px-[max(1.125rem,4cqw)]">
                    <h1 class="max-w-[20ch] text-[clamp(2.125rem,4.6cqw,3.625rem)] leading-[1.06] font-bold tracking-[-0.035em] text-balance break-words">{{ $title }}</h1>
                    <p class="text-site-lilac mt-4.5 max-w-[60ch] text-xl">{{ $description }}</p>
                </div>
            </section>
            @foreach ($text as $line)
                <p class="mx-auto w-full max-w-[73.75rem] px-[max(1.125rem,4cqw)]">{{ $line }}</p>
            @endforeach
        @endif
    </main>
</div>
