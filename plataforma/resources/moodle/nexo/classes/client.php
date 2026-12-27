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

namespace qtype_nexo;

/**
 * The only way out to NexoSkill.
 *
 * @package    qtype_nexo
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Signs every request. Nothing here says who the student is.
 */
class client {
    /** Seconds before a question is left for later. */
    private const TIMEOUT = 5;

    /** Seconds that a link to see a question lasts. */
    private const LINK = 300;

    /** @var bool it did not answer in this request: the other questions of the quiz do not wait again. */
    private static bool $down = false;

    /** @var string address of the institution, without a slash at the end. */
    private string $address;

    /** @var string public half of the key. */
    private string $id;

    /** @var string secret half of the key. */
    private string $secret;

    /**
     * Reads the settings.
     */
    public function __construct() {
        $this->address = rtrim(trim((string) get_config('qtype_nexo', 'address')), '/');
        [$this->id, $this->secret] = [...explode('.', trim((string) get_config('qtype_nexo', 'key')), 2), ''];
    }

    /**
     * Whether both settings are written.
     *
     * @return bool
     */
    public function is_ready(): bool {
        return $this->address !== '' && $this->id !== '' && $this->secret !== '';
    }

    /**
     * The only site whose messages are listened to.
     *
     * @return string
     */
    public function origin(): string {
        $parts = parse_url($this->address);
        return ($parts['scheme'] ?? 'https') . '://' . ($parts['host'] ?? '') . (isset($parts['port']) ? ':' . $parts['port'] : '');
    }

    /**
     * Where the teacher picks a question.
     *
     * @return string
     */
    public function picker_url(): string {
        return $this->address . '/pregunta-para-moodle';
    }

    /**
     * Where the browser sees a question. It is signed here, so that showing a quiz never waits for NexoSkill.
     *
     * @param string $question
     * @param string $ref
     * @param bool $review it can no longer be answered
     * @param bool $solution the quiz already allows to see the right answer
     * @return string
     */
    public function frame_url(string $question, string $ref, bool $review, bool $solution): string {
        $said = json_encode(['k' => $this->id, 'q' => $question, 'r' => $ref, 'm' => $review ? 'review' : 'answer',
            's' => $solution ? 1 : 0, 'e' => time() + self::LINK]);
        $data = rtrim(strtr(base64_encode($said), '+/', '-_'), '=');
        return $this->address . '/pregunta-de-moodle?site=' . $this->id . '#' . $data . '.' . hash_hmac('sha256', $data, $this->secret);
    }

    /**
     * Grades an answer.
     *
     * @param string $question
     * @param string $ref
     * @param string $answer JSON, as the frame gave it
     * @return float|null from 0 to 1. Null when it could not be graded now
     */
    public function grade(string $question, string $ref, string $answer): ?float {
        if (!is_array(json_decode($answer, true))) {
            return null;
        }
        // The answer travels as it came: encoding it again would turn an empty object into a list.
        $body = '{"question":' . json_encode($question) . ',"ref":' . json_encode($ref) . ',"response":' . $answer . '}';
        [$status, $said] = $this->post('grade', $body);
        $fraction = $said['data']['fraction'] ?? null;
        return $status === 200 && is_numeric($fraction) ? max(0.0, min(1.0, (float) $fraction)) : null;
    }

    /**
     * Why a code cannot be used.
     *
     * @param string $question
     * @return string|null
     */
    public function problem_with(string $question): ?string {
        if (preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i', $question) !== 1) {
            return get_string('badcode', 'qtype_nexo');
        }
        [$status, $said] = $this->post('question', json_encode(['question' => $question]));
        return $status === 200 ? null : ($said['message'] ?? get_string('unreachable', 'qtype_nexo'));
    }

    /**
     * Tests the connection.
     *
     * @return array whether it works, and what to say
     */
    public function ping(): array {
        global $CFG;
        if (!$this->is_ready()) {
            return [false, get_string('notconfigured', 'qtype_nexo')];
        }
        [$status, $said] = $this->post('ping', json_encode([
            'moodle' => \core_text::substr((string) $CFG->release, 0, 40),
            'plugin' => (string) get_config('qtype_nexo', 'version'),
        ]));
        return $status === 200
            ? [true, get_string('connected', 'qtype_nexo', s($said['data']['institution'] ?? ''))]
            : [false, s($said['message'] ?? get_string('unreachable', 'qtype_nexo'))];
    }

    /**
     * Whether NexoSkill stopped answering in this request.
     *
     * @return bool
     */
    public static function is_down(): bool {
        return self::$down;
    }

    /**
     * Sends a signed request.
     *
     * @param string $what
     * @param string $body
     * @return array status (0 when there was no answer) and what it said
     */
    private function post(string $what, string $body): array {
        global $CFG;
        if (!$this->is_ready() || self::$down) {
            return [0, []];
        }
        require_once($CFG->libdir . '/filelib.php');
        [$time, $nonce] = [(string) time(), bin2hex(random_bytes(16))];
        $sign = hash_hmac('sha256', implode("\n", ['POST', 'qtype/v1/' . $what, $time, $nonce, hash('sha256', $body)]), $this->secret);
        $curl = new \curl();
        $curl->setHeader(['Content-Type: application/json', 'Accept: application/json', 'X-Nexo-Key: ' . $this->id,
            'X-Nexo-Time: ' . $time, 'X-Nexo-Nonce: ' . $nonce, 'X-Nexo-Signature: ' . $sign]);
        $said = $curl->post($this->address . '/api/v1/qtype/v1/' . $what, $body, [
            'CURLOPT_TIMEOUT' => self::TIMEOUT, 'CURLOPT_CONNECTTIMEOUT' => 3, 'CURLOPT_FOLLOWLOCATION' => 0,
        ]);
        $status = $curl->get_errno() ? 0 : (int) ($curl->get_info()['http_code'] ?? 0);
        self::$down = $status === 0;
        $said = json_decode((string) $said, true);
        return [$status, is_array($said) ? $said : []];
    }
}
