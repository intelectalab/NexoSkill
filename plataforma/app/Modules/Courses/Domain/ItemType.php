<?php

declare(strict_types=1);

namespace App\Modules\Courses\Domain;

/** Lo que va dentro de una sección. Los nombres en la base son los del kit; en pantalla, los del alcance. */
enum ItemType: string
{
    case Text = 'LABEL';          // Texto a la vista, dentro de la sección
    case Page = 'TEXT';           // Página aparte
    case Link = 'LINK';
    case File = 'DOCUMENT';
    case Audio = 'AUDIO';
    case Folder = 'FOLDER';
    case Book = 'BOOK';
    case Slides = 'SLIDES';       // Láminas del editor visual, para mirar
    case Activity = 'ACTIVITY';   // Preguntas del banco que se corrigen solas
    case Quiz = 'QUIZ';           // Evaluación con tiempo e intentos
    case Task = 'TASK';           // Entrega con archivos y plazo
    case Forum = 'FORUM';
    case Wall = 'WALL';
    case Choice = 'CHOICE';       // Un voto por persona
    case Survey = 'SURVEY';
    case Glossary = 'GLOSSARY';
    case Video = 'VIDEO';         // Con preguntas en sus pausas
    case Live = 'LIVE';           // Clase por videollamada, en un enlace externo
    case Game = 'GAME';           // Partida en vivo: todo el curso responde a la vez, sin nota
    case Practice = 'PRACTICE';   // Un tema del banco, en un nivel
    case Scorm = 'SCORM';         // Paquete hecho en un programa de autor
    case External = 'EXTERNAL';   // Otra plataforma, que puede mandar la nota
    case Certificate = 'CERTIFICATE'; // Lo que falta para recibirlo, o el certificado

    /** Un texto a la vista y el certificado no se «completan»: no cuentan para el avance. */
    public function counts(): bool
    {
        return $this !== self::Text && $this !== self::Certificate;
    }

    /** Cómo se completa lo que hay que hacer: ni abrirlo ni marcarlo alcanza. Null si lo decide el docente. */
    public function completion(): ?Completion
    {
        return match ($this) {
            self::Activity, self::Quiz, self::Task, self::Choice, self::Survey, self::Live, self::Game, self::Practice, self::Scorm, self::External, self::Certificate => Completion::Submit,
            self::Forum, self::Wall, self::Glossary => Completion::Post,
            self::Video => Completion::Watch,
            default => null,
        };
    }

    /** Puede pedir una nota para darse por terminado: lo que tiene su nota en el libro, y las preguntas de una actividad o de un video. */
    public function canBePassed(): bool
    {
        return in_array($this, [self::Quiz, self::Task, self::Scorm, self::External, self::Activity, self::Video], true);
    }

    /** Lo lleva el módulo Participation, con su propia pantalla. La de una partida es de LiveGames. */
    public function isShared(): bool
    {
        return in_array($this, [self::Forum, self::Wall, self::Choice, self::Survey, self::Glossary, self::Video, self::Live, self::Game], true);
    }

    /** Lo que puede llevar un curso de kinder: nada que saque a otra página, que converse con otros ni que dé un archivo. En el muro, la docente ve cada foto antes que nadie. */
    public function isForChildren(): bool
    {
        return in_array($this, [self::Text, self::Page, self::Audio, self::Book, self::Slides, self::Activity, self::Wall, self::Task], true);
    }

    /** Vive en course_activities, no en course_resources. */
    public function isActivity(): bool
    {
        return $this->isGraded() || $this->isShared() || $this === self::Scorm || $this === self::External;
    }

    /** Siempre tiene peso en la nota del curso. Un paquete SCORM o una herramienta externa, solo si el docente lo pide. */
    public function isGraded(): bool
    {
        return $this === self::Quiz || $this === self::Task;
    }

    public function fileKind(): ?string
    {
        return match ($this) {
            self::File, self::Folder => 'document',
            self::Audio => 'audio',
            default => null,
        };
    }
}
