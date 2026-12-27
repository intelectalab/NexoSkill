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
 * Talks with the frame of the question: keeps its answer in the form of the quiz, and gives it as much height as it needs.
 *
 * @module     qtype_nexo/frame
 * @copyright  2026 NexoSkill
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * @param {string} id the box with the frame and its two fields
 * @param {string} origin the only site it listens to
 */
export const init = (id, origin) => {
    const box = document.getElementById(id);
    const frame = box.querySelector('iframe');
    const field = (name) => box.querySelector('[data-nexo="' + name + '"]');
    window.addEventListener('message', (e) => {
        if (e.origin !== origin || e.source !== frame.contentWindow || !e.data) {
            return;
        }
        if (e.data.nexo === 'height') {
            frame.style.height = Math.min(Math.max(Number(e.data.height) || 0, 80), 6000) + 'px';
        } else if (e.data.nexo === 'ready') {
            const saved = field('answer').value;
            frame.contentWindow.postMessage({nexo: 'start', response: saved === '' ? null : JSON.parse(saved)}, origin);
        } else if (e.data.nexo === 'answer' && field('answer').name) {
            const answer = e.data.response === null ? '' : JSON.stringify(e.data.response);
            field('complete').value = e.data.complete ? '1' : '';
            field('answer').value = answer;
            // The quiz saves by itself when a field says that it changed.
            field('answer').dispatchEvent(new Event('change', {bubbles: true}));
        }
    });
};
