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
 * Restore.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Restores the options of the question.
 */
class restore_qtype_nexo_plugin extends restore_qtype_plugin {
    /**
     * The paths of this question type.
     *
     * @return restore_path_element[]
     */
    protected function define_question_plugin_structure() {
        return [new restore_path_element('nexo', $this->get_pathfor('/nexo'))];
    }

    /**
     * Restores one question, only when it is new here.
     *
     * @param array $data
     */
    public function process_nexo($data) {
        global $DB;
        if ($this->get_mappingid('question_created', $this->get_old_parentid('question'))) {
            $DB->insert_record('qtype_nexo_options', (object) [
                'questionid' => $this->get_new_parentid('question'),
                'questionref' => $data['questionref'],
            ]);
        }
    }
}
