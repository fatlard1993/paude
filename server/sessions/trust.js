import { isHomeFolder } from '../projects';

// How long a new session is watched for Claude's trust question about its folder
const TRUST_WAIT_MS = 90_000;
const TRUST_POLL_MS = 500;
// Claude Code words the question two ways: the older one, and "Trust this folder?" as 2.1.353 asks it
const TRUST_QUESTION = /Is this a project you created or one you trust|Trust this folder\?/;
const TRUST_YES = /Yes, I trust this folder/;
// Down is pressed at most this often before giving up, so a dialog that never moves is never answered
const TRUST_PRESSES = 6;

const screenLines = session => {
	const buffer = session.mirror.buffer.active;
	const lines = [];

	for (let y = 0; y < buffer.length; y++) lines.push(buffer.getLine(y)?.translateToString(true) ?? '');

	return lines;
};

// The first Claude in a folder asks whether to trust it, on its screen, with nothing a hook reports and no numbered
// answer the dialog reader could offer. Answered here: Down until the cursor is on "Yes", and only then Enter, since an
// Enter that lands while the cursor still sits on the default, "No, exit", ends the session. Resolves to whether it was
// answered.
export const acceptTrust = async (session, { waitMs = TRUST_WAIT_MS, pollMs = TRUST_POLL_MS } = {}) => {
	const until = Date.now() + waitMs;
	let pressed = 0;

	while (Date.now() < until) {
		if (session.ended) return false;

		const lines = screenLines(session);
		const asking = lines.some(line => TRUST_QUESTION.test(line)) && lines.some(line => TRUST_YES.test(line));

		if (asking) {
			if (lines.some(line => /^\s*❯/.test(line) && TRUST_YES.test(line))) {
				session.typeIn('\r');

				return true;
			}
			if (pressed >= TRUST_PRESSES) return false;
			session.typeIn('\x1b[B');
			pressed += 1;
		}
		await Bun.sleep(pollMs);
	}

	return false;
};

// Claude Code never records trust for the home folder: its answer holds for one Claude only, so a machine's own session
// (a ship-wide tidy-up, the watch) is asked at every start and every resume. paude answers it for each Claude it starts
// there; one taken back from under dtach is already past it.
export const trustsItself = ({ cwd, adopt }) => !adopt && isHomeFolder(cwd);
