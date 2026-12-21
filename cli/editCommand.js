import { INSTALLED_EDITORS, NO_EDITOR, TERMINAL_EDITORS } from '../shared/terminalEditor';

// What the side terminal runs to edit a file, chosen as terminalEditor chooses, by the shell on the machine the side
// terminal runs on. sh splits an editor named with its options (`nvim -p`), which zsh wouldn't.
const SCRIPT = [
	'for named in "$PAUDE_EDITOR" "$VISUAL" "$EDITOR"; do',
	`case "\${named##*/}" in ${TERMINAL_EDITORS.map(pattern => pattern.replace(/ /g, '\\ ')).join('|')}) exec $named "$1";; esac`,
	'done',
	`for installed in ${INSTALLED_EDITORS.join(' ')}; do command -v "$installed" >/dev/null && exec "$installed" "$1"; done`,
	`echo "${NO_EDITOR}"; sleep 3`,
].join('\n');

const quoted = text => `'${text.replace(/'/g, `'\\''`)}'`;

const editCommand = path => `exec sh -c ${quoted(SCRIPT)} editor ${quoted(path)}`;

export default editCommand;
