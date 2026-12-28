const FOOTER = /^enter to confirm · esc to cancel$/i;
const OPENS = /^This session is /;
const AGE_THEN_COST = /^(This session is .+? tokens\.)\s*(.+)$/;
const OPTION = /^\s*(❯)?\s*(\d+)\.\s+(.+)$/;
const LOOK_BACK_ROWS = 40;
// What another session may choose here. The rest is the person's: "Don't ask again" is a setting that lasts.
const FOR_A_SESSION = /^Resume (from (a )?summary|full session)\b/;

const PICK_POLL_MS = 100;
// How long the cursor is given to move after a key, and the question to close after Enter
const MOVE_WAIT_MS = 2000;
const CLOSE_WAIT_MS = 10_000;

// Claude Code's question as it resumes an old, large conversation, from a screen (an xterm buffer): in the shape
// readDialog gives, with `resume`, and `on`, the key of the option its cursor is on. Claude Code reports it to no hook.
// Only while it is the last thing on the screen: the same words quoted in a conversation have the prompt box under them.
//
//  This session is 10h 26m old and 366k tokens.
//  Resuming the full session uses a lot of your usage limits. Resuming from a summary uses less.
//  ❯ 1. Resume from summary
//    2. Resume full session as-is
//    3. Don't ask again
//  enter to confirm · esc to cancel
export const readResumeQuestion = buffer => {
	const textOf = y => buffer.getLine(y)?.translateToString(true).trimEnd() ?? '';
	let footer = buffer.length - 1;

	while (footer > 0 && !textOf(footer).trim()) footer -= 1;
	if (!FOOTER.test(textOf(footer).trim())) return null;

	let first = footer - 1;
	const furthest = Math.max(0, footer - LOOK_BACK_ROWS);

	while (first >= furthest && !OPENS.test(textOf(first).trim())) first -= 1;
	if (first < furthest) return null;

	const said = [];
	const options = [];
	let on = null;

	for (let y = first; y < footer; y++) {
		const text = textOf(y);
		const option = OPTION.exec(text);

		if (option) {
			options.push({ key: option[2], label: option[3].trim(), detail: '' });
			if (option[1]) on = option[2];
		} else if (!text.trim()) continue;
		else if (options.length) options.at(-1).label += ` ${text.trim()}`;
		else said.push(text.trim());
	}

	const words = AGE_THEN_COST.exec(said.join(' '));

	if (!words || options.length < 2) return null;

	return { resume: true, title: 'Resuming this session', details: [words[1]], question: words[2], options, on };
};

export const mayChoose = ({ label }) => FOR_A_SESSION.test(label);

const becomes = async (check, waitMs) => {
	for (const until = Date.now() + waitMs; Date.now() < until; await Bun.sleep(PICK_POLL_MS)) if (check()) return true;

	return check();
};

// Chooses the option with this label: the cursor is moved to it a row at a time, each move seen on the screen before
// the next key, and Enter is pressed once, only with the cursor on it. Resolves to whether the question closed on it.
export const chooseResume = async (session, label, { moveMs = MOVE_WAIT_MS, closeMs = CLOSE_WAIT_MS } = {}) => {
	const asked = () => (session.ended ? null : session.resumeQuestion());

	for (;;) {
		const now = asked();
		const to = now?.options.findIndex(option => option.label === label) ?? -1;
		const from = now?.options.findIndex(option => option.key === now.on) ?? -1;

		if (to === -1 || from === -1) return false;
		if (to === from) break;

		session.typeIn(to > from ? '\x1b[B' : '\x1b[A');
		if (!(await becomes(() => asked()?.on !== now.on, moveMs))) return false;
	}

	session.typeIn('\r');

	return (await becomes(() => !asked(), closeMs)) && !session.ended;
};
