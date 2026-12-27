<?php
// This file is part of the NexoSkill question type for Moodle - https://moodle.org/
//
// This plugin is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This plugin is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Question type class. It only keeps which question to ask for: its content stays in NexoSkill.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->libdir . '/questionlib.php');
require_once($CFG->dirroot . '/question/engine/lib.php');
require_once($CFG->dirroot . '/question/type/nexo/question.php');

/**
 * The NexoSkill question type.
 */
class qtype_nexo extends question_type {
    #[\Override]
    public function extra_question_fields() {
        return ['qtype_nexo_options', 'questionref'];
    }

    #[\Override]
    public function get_random_guess_score($questiondata) {
        return null;
    }

    #[\Override]
    public function can_analyse_responses() {
        return false;
    }
}
