// Editors that run in a terminal, as shell patterns on what an editor variable names after its last slash. $VISUAL
// and $EDITOR often name a desktop editor, like `code`, that opens on the machine's screen and not in the terminal.
export const TERMINAL_EDITORS = [
	'nvim*',
	'vim*',
	'vi',
	'vi *',
	'nano*',
	'micro*',
	'hx*',
	'helix*',
	'kak*',
	'emacs*-nw*',
	'mg*',
	'joe*',
	'ne',
];

// Tried in order when nothing named is one
export const INSTALLED_EDITORS = ['nvim', 'vim', 'nano', 'vi'];

export const NO_EDITOR = 'No terminal editor found: set PAUDE_EDITOR.';

const NAMED = ['PAUDE_EDITOR', 'VISUAL', 'EDITOR'];

const PATTERNS = TERMINAL_EDITORS.map(
	pattern => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`),
);

export const runsInTerminal = named => {
	const last = named.slice(named.lastIndexOf('/') + 1);

	return PATTERNS.some(pattern => pattern.test(last));
};

// The command, run by a shell with the file after it, that edits in the terminal it's run in: the editor named, when
// it runs in one, or the first installed; one that says there is none, when there is none
export const terminalEditor = (env, which) =>
	NAMED.map(name => env[name]).find(named => named && runsInTerminal(named)) ??
	INSTALLED_EDITORS.find(name => which(name)) ??
	`sh -c 'echo "${NO_EDITOR}"; sleep 3' editor`;
