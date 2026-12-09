import { isMac } from '@vanilla-bean/components';

import { copySelection, isCopyKey } from './copySelection';

// Command with these does what a Mac terminal makes it do: clears the line back to its start, or goes to either end.
// Option with these deletes a word or jumps one, sent here rather than left to the browser, which may take them for
// its own editing.
const MAC_LINE_KEYS = { Backspace: '\x15', ArrowLeft: '\x01', ArrowRight: '\x05' };
const MAC_WORD_KEYS = { Backspace: '\x1b\x7f', ArrowLeft: '\x1bb', ArrowRight: '\x1bf' };
// xterm sends Shift+Enter as a bare Enter, which submits; Claude Code takes Escape then Enter as a new line
const NEWLINE = '\x1b\r';

// Off a Mac, Ctrl+V is the browser's paste, as Cmd+V is on one: xterm would send it as ^V, which Claude Code takes as
// pasting an image from the clipboard of the machine it runs on, and from paude's service that's never the clipboard of
// the device being pasted from. The browser's paste brings that one's: text typed in, an image or file attached.
const isPasteKey = (event, mac) =>
	!mac && event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && event.key.toLowerCase() === 'v';

// xterm's key handler: the Mac's line and word keys and Shift+Enter sent as the terminal takes them, Ctrl+C with
// something selected copying it rather than interrupting Claude, and Ctrl+V pasting. `leave(event)` names keys left to
// the page.
const claudeKeys =
	({ terminal, send, canType, leave = () => false, mac = isMac() }) =>
	event => {
		const lineKey =
			(event.metaKey && !event.ctrlKey && !event.altKey && MAC_LINE_KEYS[event.key]) ||
			(event.altKey && !event.ctrlKey && !event.metaKey && MAC_WORD_KEYS[event.key]) ||
			(event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && event.key === 'Enter' && NEWLINE);

		if (lineKey) {
			event.preventDefault();
			if (event.type === 'keydown' && canType()) send(lineKey);

			return false;
		}
		if (leave(event) || isPasteKey(event, mac)) return false;

		const copy = isCopyKey(event, terminal);

		if (copy) {
			event.preventDefault();
			copySelection(terminal, { unwrap: true });
		}

		return !copy;
	};

export default claudeKeys;
