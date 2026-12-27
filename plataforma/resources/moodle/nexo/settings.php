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
 * Settings: the address of the institution and its key.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($ADMIN->fulltree) {
    $settings->add(new admin_setting_configtext(
        'qtype_nexo/address',
        new lang_string('address', 'qtype_nexo'),
        new lang_string('address_desc', 'qtype_nexo'),
        '',
        PARAM_URL
    ));
    $settings->add(new admin_setting_configpasswordunmask(
        'qtype_nexo/key',
        new lang_string('key', 'qtype_nexo'),
        new lang_string('key_desc', 'qtype_nexo'),
        ''
    ));
    $settings->add(new admin_setting_heading('qtype_nexo/check', '', html_writer::link(
        new moodle_url('/question/type/nexo/check.php', ['sesskey' => sesskey()]),
        get_string('check', 'qtype_nexo'),
        ['class' => 'btn btn-secondary']
    ) . ' ' . get_string('check_desc', 'qtype_nexo')));
}
