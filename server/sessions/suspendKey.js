// Claude Code binds Ctrl+Z to suspend: it lets go of the terminal and stops itself with SIGTSTP, to be continued by
// the shell that started it. Under paude no shell started it, and Linux discards a stop signal sent to an orphaned
// process group, so Claude keeps running with its screen gone, waiting for a SIGCONT nothing will send.
const ESC = '\x1b';
// Shift, Ctrl, and the lock bits a terminal may add; a modifier is 1 + its bits
const CTRL = 4;
const LOCKS = 64 | 128;
const SUSPEND = new RegExp(
	[
		'\\x1a',
		// kitty keyboard protocol: 122 is z, with any alternate keys, event type and text after it
		`${ESC}\\[122(?::\\d*)*;(\\d+)(?::\\d+)?(?:;[\\d:]*)?u`,
		// xterm's modifyOtherKeys
		`${ESC}\\[27;(\\d+);122~`,
	].join('|'),
	'g',
);

const isCtrlAlone = modifier => ((Number(modifier) - 1) & ~LOCKS) === CTRL;

// The input with every Ctrl+Z taken out, in whichever encoding the terminal sent it
const withoutSuspendKey = data =>
	data.replace(SUSPEND, (key, kitty, other) => (key === '\x1a' || isCtrlAlone(kitty ?? other) ? '' : key));

export default withoutSuspendKey;
