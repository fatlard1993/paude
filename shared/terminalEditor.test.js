import { expect, test } from 'bun:test';

import { NO_EDITOR, runsInTerminal, terminalEditor } from './terminalEditor';

const none = () => null;

test('an editor named that runs in a terminal is the one, options and all; a desktop one is passed over', () => {
	expect(terminalEditor({ PAUDE_EDITOR: 'nvim -p', VISUAL: 'vim' }, none)).toBe('nvim -p');
	expect(terminalEditor({ VISUAL: '/usr/local/bin/code', EDITOR: '/usr/bin/nano' }, none)).toBe('/usr/bin/nano');
	expect(terminalEditor({ EDITOR: 'emacs -nw' }, none)).toBe('emacs -nw');
});

test('with none named, the first installed; with none installed, one that says so', () => {
	expect(terminalEditor({ EDITOR: 'code -w' }, name => name === 'nano' || name === 'vi')).toBe('nano');
	expect(terminalEditor({}, none)).toContain(NO_EDITOR);
});

test('what runs in a terminal and what does not', () => {
	for (const named of ['vi', 'vi -R', 'nvim.appimage', '/opt/bin/hx', 'ne', 'emacsclient -nw']) {
		expect(runsInTerminal(named)).toBe(true);
	}
	for (const named of ['code', 'code -w', 'emacs', 'gedit', 'subl -w', 'view', 'nedit']) {
		expect(runsInTerminal(named)).toBe(false);
	}
});
