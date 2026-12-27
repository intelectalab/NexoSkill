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

namespace qtype_nexo\task;

/**
 * Grades what was left pending because NexoSkill did not answer.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Every five minutes.
 */
class regrade_pending extends \core\task\scheduled_task {
    #[\Override]
    public function get_name() {
        return get_string('regradepending', 'qtype_nexo');
    }

    #[\Override]
    public function execute() {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/question/engine/lib.php');
        $pending = $DB->get_records_sql("
            SELECT qa.id, qa.questionusageid, qa.slot
              FROM {question_attempts} qa
              JOIN {question} q ON q.id = qa.questionid AND q.qtype = 'nexo'
              JOIN {question_attempt_steps} s ON s.questionattemptid = qa.id
             WHERE s.state = 'needsgrading' AND s.timecreated > :since
                   AND s.sequencenumber = (SELECT MAX(l.sequencenumber) FROM {question_attempt_steps} l WHERE l.questionattemptid = qa.id)
          ORDER BY s.timecreated, qa.id", ['since' => time() - 30 * DAYSECS], 0, 1000);
        foreach ($pending as $one) {
            if (\qtype_nexo\client::is_down()) {
                mtrace('NexoSkill is not answering. It will be tried again later.');
                return;
            }
            try {
                $this->regrade((int) $one->questionusageid, (int) $one->slot);
            } catch (\Throwable $e) {
                mtrace("Question attempt $one->id: " . $e->getMessage());
            }
        }
    }

    /**
     * Grades one question again, with the answer it already has.
     *
     * @param int $usageid
     * @param int $slot
     */
    private function regrade(int $usageid, int $slot): void {
        global $DB;
        $attempt = $DB->get_record('quiz_attempts', ['uniqueid' => $usageid]);
        if ($attempt && $attempt->state !== 'finished') {
            return; // The student is still in it: saving now could undo what they are writing.
        }
        $transaction = $DB->start_delegated_transaction();
        $quba = \question_engine::load_questions_usage_by_activity($usageid);
        $quba->regrade_question($slot, true);
        if ($quba->get_question_state($slot) !== \question_state::$needsgrading) {
            \question_engine::save_questions_usage_by_activity($quba);
            if ($attempt) {
                $DB->update_record('quiz_attempts', (object) ['id' => $attempt->id, 'timemodified' => time(), 'sumgrades' => $quba->get_total_mark()]);
                \mod_quiz\quiz_attempt::create($attempt->id)->get_quizobj()->get_grade_calculator()->recompute_final_grade($attempt->userid);
            }
        }
        $transaction->allow_commit();
    }
}
