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
 * Backup: the reference, not the content.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Backs up the options of the question.
 */
class backup_qtype_nexo_plugin extends backup_qtype_plugin {
    /**
     * The structure of this question type.
     *
     * @return backup_plugin_element
     */
    protected function define_question_plugin_structure() {
        $plugin = $this->get_plugin_element(null, '../../qtype', 'nexo');
        $wrapper = new backup_nested_element($this->get_recommended_name());
        $plugin->add_child($wrapper);
        $options = new backup_nested_element('nexo', ['id'], ['questionref']);
        $wrapper->add_child($options);
        $options->set_source_table('qtype_nexo_options', ['questionid' => backup::VAR_PARENTID]);
        return $plugin;
    }
}
