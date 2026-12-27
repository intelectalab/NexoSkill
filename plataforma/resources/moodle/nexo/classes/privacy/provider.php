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

namespace qtype_nexo\privacy;

/**
 * Privacy: what is sent to NexoSkill.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

use core_privacy\local\metadata\collection;

/**
 * No name, no email and no id: a random reference and the answer.
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\data_provider,
    \core_privacy\local\request\plugin\provider {
    #[\Override]
    public static function get_metadata(collection $collection): collection {
        return $collection->add_external_location_link('nexoskill', [
            'ref' => 'privacy:metadata:ref',
            'answer' => 'privacy:metadata:answer',
        ], 'privacy:metadata');
    }

    #[\Override]
    public static function get_contexts_for_userid(int $userid): \core_privacy\local\request\contextlist {
        return new \core_privacy\local\request\contextlist();
    }

    #[\Override]
    public static function export_user_data(\core_privacy\local\request\approved_contextlist $contextlist) {
        // The answers belong to the quiz, and it exports them.
    }

    #[\Override]
    public static function delete_data_for_all_users_in_context(\context $context) {
        // Nothing here belongs to a person.
    }

    #[\Override]
    public static function delete_data_for_user(\core_privacy\local\request\approved_contextlist $contextlist) {
        // Nothing here belongs to a person.
    }
}
