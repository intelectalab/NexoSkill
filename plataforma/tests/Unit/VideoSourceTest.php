<?php

declare(strict_types=1);

use App\Modules\Participation\Domain\VideoSource;

it('reconoce de dónde es un video', function (string $text, array $expected): void {
    expect(array_values(VideoSource::read($text)->toArray()))->toBe($expected);
})->with([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s', ['YOUTUBE', 'dQw4w9WgXcQ', null, null]],
    ['https://m.youtube.com/shorts/dQw4w9WgXcQ', ['YOUTUBE', 'dQw4w9WgXcQ', null, null]],
    ['<iframe width="560" src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?a=1&amp;b=2"></iframe>', ['YOUTUBE', 'dQw4w9WgXcQ', null, null]],
    ['https://vimeo.com/76979871', ['VIMEO', '76979871', null, null]],
    ['https://vimeo.com/76979871/8272103f6e', ['VIMEO', '76979871', null, '8272103f6e']],
    ['https://player.vimeo.com/video/76979871?h=8272103f6e', ['VIMEO', '76979871', null, '8272103f6e']],
    ['https://iframe.mediadelivery.net/embed/759/eb1c4f77-0cda-46be-b47d-1118ad7c2ffe', ['BUNNY', 'eb1c4f77-0cda-46be-b47d-1118ad7c2ffe', '759', null]],
    ['https://ejemplo.test/clase.MP4?x=1', ['FILE', 'https://ejemplo.test/clase.MP4?x=1', null, null]],
]);

it('rechaza lo que no es un video', function (string $text): void {
    expect(fn () => VideoSource::read($text))->toThrow(InvalidArgumentException::class);
})->with(['', 'http://vimeo.com/76979871', 'https://youtube.com.malo.test/watch?v=dQw4w9WgXcQ', 'https://www.youtube.com/playlist?list=PL1', 'https://vimeo.com/channels/staff', 'https://ejemplo.test/lista.m3u8', 'https://user@']);
