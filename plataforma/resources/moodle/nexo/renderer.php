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
 * Renderer: the question lives in a frame served by NexoSkill.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Shows the frame, and keeps in the form of the quiz what the student answers in it.
 */
class qtype_nexo_renderer extends qtype_renderer {
    #[\Override]
    public function formulation_and_controls(question_attempt $qa, question_display_options $options) {
        $question = $qa->get_question();
        $client = new \qtype_nexo\client();
        $answer = (string) $qa->get_last_qt_var('answer', '');
        $solution = $options->readonly && $qa->get_state()->is_finished()
            && $options->rightanswer == question_display_options::VISIBLE;
        $id = $qa->get_qt_field_name('frame');

        $output = html_writer::div($question->format_questiontext($qa), 'qtext');
        if (!$client->is_ready()) {
            return $output . html_writer::div(get_string('notconfigured', 'qtype_nexo'), 'alert alert-warning');
        }

        $frame = html_writer::tag('iframe', '', [
            'src' => $client->frame_url($question->questionref, $question->ref, (bool) $options->readonly, $solution),
            'title' => get_string('pluginname', 'qtype_nexo'),
            'sandbox' => 'allow-scripts allow-forms allow-same-origin',
            'referrerpolicy' => 'no-referrer',
            'style' => 'width:100%;height:420px;border:0;display:block',
        ]);
        $inputs = '';
        foreach (['answer' => $answer, 'complete' => (string) $qa->get_last_qt_var('complete', '')] as $name => $value) {
            $attributes = ['type' => 'hidden', 'data-nexo' => $name, 'value' => $value];
            if (!$options->readonly) {
                $attributes['name'] = $qa->get_qt_field_name($name);
            }
            $inputs .= html_writer::empty_tag('input', $attributes);
        }
        $output .= html_writer::div($frame . $inputs, 'ablock', ['id' => $id]);
        $output .= html_writer::tag('noscript', get_string('needsjs', 'qtype_nexo'));
        if ($qa->get_state() == question_state::$invalid) {
            $output .= html_writer::div($question->get_validation_error($qa->get_last_qt_data()), 'validationerror');
        }
        if ($qa->get_state() == question_state::$needsgrading) {
            $output .= html_writer::div(get_string('pending', 'qtype_nexo'), 'alert alert-info');
        }

        $this->page->requires->js_call_amd('qtype_nexo/frame', 'init', [$id, $client->origin()]);
        return $output;
    }
}
