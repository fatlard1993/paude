const POLL_MS = 100;
// How long the cursor is given to move after a key, and the question to close after Enter
const MOVE_WAIT_MS = 2000;
const CLOSE_WAIT_MS = 10_000;

const becomes = async (check, waitMs) => {
	for (const until = Date.now() + waitMs; Date.now() < until; await Bun.sleep(POLL_MS)) if (check()) return true;

	return check();
};

// Chooses the option with this label at a question answered with a cursor, as `read` gives it ({ question, options,
// on }, or null): the cursor is moved to it a row at a time, each move seen on the screen before the next key, and
// Enter is pressed once, only with the cursor on it. Resolves to whether that question closed on it.
export const chooseByCursor = async (session, read, label, { moveMs = MOVE_WAIT_MS, closeMs = CLOSE_WAIT_MS } = {}) => {
	const first = read()?.question;
	const asked = () => {
		const now = session.ended ? null : read();

		return now?.question === first ? now : null;
	};

	for (let moves = 0; ; moves += 1) {
		const now = asked();
		const to = now?.options.findIndex(option => option.label === label) ?? -1;
		const from = now?.options.findIndex(option => option.key === now.on) ?? -1;

		if (to === -1 || from === -1 || moves > now.options.length) return false;
		if (to === from) break;

		session.typeIn(to > from ? '\x1b[B' : '\x1b[A');
		if (!(await becomes(() => asked()?.on !== now.on, moveMs))) return false;
	}

	session.typeIn('\r');

	return (await becomes(() => !asked(), closeMs)) && !session.ended;
};
