<?php

declare(strict_types=1);

namespace App\Modules\Questions\Application\Import;

use ZipArchive;

/** El Word de ejemplo: el docente borra las preguntas, escribe las suyas y lo sube. */
final class WordTemplate
{
    private const string OPEN = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

    private const string W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

    private const string PACKAGE = 'http://schemas.openxmlformats.org/package/2006';

    private const string OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

    private const string WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

    /** Una viñeta lleva «-», y la correcta, «*». Van en negrita, porque Word cambia los asteriscos. */
    private const array LINES = [
        'Tema: Seguridad en el trabajo', '',
        '¿Qué equipo protege la vista?', '- Casco', '* Lentes de seguridad', '- Guantes', '',
        'El casco tiene fecha de vencimiento.', 'Verdadero', '',
        '¿Cuáles son equipos de protección? (hay más de una)', '* Casco', '- Escoba', '* Arnés', '',
        '¿Cuántos días tiene una semana?', '= 7',
    ];

    public static function write(string $path): void
    {
        $body = self::line('Plantilla de preguntas', style: 'Titulo')
            .self::line('Borra los ejemplos y escribe las tuyas. Las opciones van con viñetas y la correcta en negrita. Deja una línea vacía entre preguntas. Al terminar, sube este archivo.', style: 'Indicacion');
        foreach (self::LINES as $line) {
            $sign = preg_match('/^([-*]) (.*)$/u', $line, $m) === 1 ? $m[1] : '';
            $body .= self::line($sign === '' ? $line : $m[2], $sign === '' ? '' : 'Vineta', $sign === '*');
        }
        $zip = new ZipArchive;
        $zip->open($path, ZipArchive::OVERWRITE | ZipArchive::CREATE);
        foreach ([
            '[Content_Types].xml' => '<Types xmlns="'.self::PACKAGE.'/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                .'<Override PartName="/word/document.xml" ContentType="'.self::WORD.'.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="'.self::WORD.'.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="'.self::WORD.'.numbering+xml"/></Types>',
            '_rels/.rels' => '<Relationships xmlns="'.self::PACKAGE.'/relationships"><Relationship Id="rId1" Type="'.self::OFFICE.'/officeDocument" Target="word/document.xml"/></Relationships>',
            'word/_rels/document.xml.rels' => '<Relationships xmlns="'.self::PACKAGE.'/relationships"><Relationship Id="rId1" Type="'.self::OFFICE.'/styles" Target="styles.xml"/><Relationship Id="rId2" Type="'.self::OFFICE.'/numbering" Target="numbering.xml"/></Relationships>',
            'word/document.xml' => '<w:document '.self::W."><w:body>$body<w:sectPr><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1418\" w:right=\"1418\" w:bottom=\"1418\" w:left=\"1418\" w:header=\"708\" w:footer=\"708\" w:gutter=\"0\"/></w:sectPr></w:body></w:document>",
            'word/numbering.xml' => '<w:numbering '.self::W.'><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>',
            'word/styles.xml' => '<w:styles '.self::W.'><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="24"/><w:lang w:val="es-PE"/></w:rPr></w:rPrDefault></w:docDefaults>'
                .'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
                .'<w:style w:type="paragraph" w:styleId="Titulo"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>'
                .'<w:style w:type="paragraph" w:styleId="Indicacion"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:color w:val="555555"/></w:rPr></w:style>'
                .'<w:style w:type="paragraph" w:styleId="Vineta"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style></w:styles>',
        ] as $name => $xml) {
            $zip->addFromString($name, self::OPEN.$xml);
        }
        $zip->close();
    }

    private static function line(string $text, string $style = '', bool $bold = false): string
    {
        return '<w:p>'.($style === '' ? '' : "<w:pPr><w:pStyle w:val=\"$style\"/></w:pPr>")
            .($text === '' ? '' : '<w:r>'.($bold ? '<w:rPr><w:b/></w:rPr>' : '').'<w:t>'.htmlspecialchars($text, ENT_XML1).'</w:t></w:r>').'</w:p>';
    }
}
