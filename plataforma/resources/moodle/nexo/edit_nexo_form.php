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
 * Editing form.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * The teacher picks the question in NexoSkill and pastes its code here.
 */
class qtype_nexo_edit_form extends question_edit_form {
    #[\Override]
    protected function definition_inner($mform) {
        $client = new \qtype_nexo\client();
        $mform->addElement('header', 'nexoheader', get_string('pluginname', 'qtype_nexo'));
        $mform->setExpanded('nexoheader');
        if ($client->is_ready()) {
            $mform->addElement('static', 'nexolink', '', html_writer::link(
                $client->picker_url(),
                get_string('pick', 'qtype_nexo'),
                ['target' => '_blank', 'rel' => 'noopener', 'class' => 'btn btn-secondary']
            ));
        } else {
            $mform->addElement('static', 'nexolink', '', get_string('notconfigured', 'qtype_nexo'));
        }
        $mform->addElement('text', 'questionref', get_string('questionref', 'qtype_nexo'), ['size' => 42, 'maxlength' => 36]);
        $mform->setType('questionref', PARAM_ALPHANUMEXT);
        $mform->addRule('questionref', null, 'required', null, 'client');
        $mform->addHelpButton('questionref', 'questionref', 'qtype_nexo');
    }

    #[\Override]
    protected function data_preprocessing($question) {
        $question = parent::data_preprocessing($question);
        // Moodle requires a text above the question. The real one is in NexoSkill.
        if (empty($question->id) && is_array($question->questiontext ?? null) && ($question->questiontext['text'] ?? '') === '') {
            $question->questiontext['text'] = get_string('defaulttext', 'qtype_nexo');
        }
        return $question;
    }

    #[\Override]
    public function validation($data, $files) {
        $errors = parent::validation($data, $files);
        if (!isset($errors['questionref'])) {
            $problem = (new \qtype_nexo\client())->problem_with(trim($data['questionref'] ?? ''));
            if ($problem !== null) {
                $errors['questionref'] = $problem;
            }
        }
        return $errors;
    }

    #[\Override]
    public function qtype() {
        return 'nexo';
    }
}
