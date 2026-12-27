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
 * Question definition class.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/question/type/questionbase.php');

/**
 * One question that is shown and graded by NexoSkill.
 */
class qtype_nexo_question extends question_graded_automatically {
    /** @var string the question in NexoSkill. */
    public $questionref;

    /** @var string random reference of this attempt: NexoSkill never knows whose it is. */
    public $ref = '';

    #[\Override]
    public function start_attempt(question_attempt_step $step, $variant) {
        // No request is made here: starting a quiz never waits for NexoSkill.
        $this->ref = bin2hex(random_bytes(20));
        $step->set_qt_var('_ref', $this->ref);
    }

    #[\Override]
    public function apply_attempt_state(question_attempt_step $step) {
        $this->ref = (string) $step->get_qt_var('_ref');
    }

    #[\Override]
    public function make_behaviour(question_attempt $qa, $preferredbehaviour) {
        // The other behaviours turn a missing grade into a zero, and an outage must never cost marks.
        $use = $preferredbehaviour === 'immediatefeedback' ? 'immediatefeedback' : 'deferredfeedback';
        return question_engine::make_archetypal_behaviour($use, $qa);
    }

    #[\Override]
    public function get_expected_data() {
        return ['answer' => PARAM_RAW, 'complete' => PARAM_BOOL];
    }

    #[\Override]
    public function get_correct_response() {
        return null;
    }

    #[\Override]
    public function is_gradable_response(array $response) {
        return ($response['answer'] ?? '') !== '';
    }

    #[\Override]
    public function is_complete_response(array $response) {
        return $this->is_gradable_response($response) && !empty($response['complete']);
    }

    #[\Override]
    public function get_validation_error(array $response) {
        return $this->is_complete_response($response) ? '' : get_string('incomplete', 'qtype_nexo');
    }

    #[\Override]
    public function is_same_response(array $prevresponse, array $newresponse) {
        return question_utils::arrays_same_at_key_missing_is_blank($prevresponse, $newresponse, 'answer');
    }

    #[\Override]
    public function summarise_response(array $response) {
        return $this->is_gradable_response($response) ? get_string('answered', 'qtype_nexo') : null;
    }

    #[\Override]
    public function grade_response(array $response) {
        $fraction = (new \qtype_nexo\client())->grade($this->questionref, $this->ref, $response['answer']);
        if ($fraction === null) {
            // Never a zero: qtype_nexo\task\regrade_pending tries again.
            return [null, question_state::$needsgrading];
        }
        return [$fraction, question_state::graded_state_for_fraction($fraction)];
    }

    #[\Override]
    public function validate_can_regrade_with_other_version(question_definition $otherversion): ?string {
        $problem = parent::validate_can_regrade_with_other_version($otherversion);
        if ($problem === null && $otherversion->questionref !== $this->questionref) {
            return get_string('otherquestion', 'qtype_nexo');
        }
        return $problem;
    }
}
