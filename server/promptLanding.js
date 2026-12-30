import { waitingMessages } from './claudeInbox';
import { statusOf } from './activity';
import { runningSession } from './sessions/running';
import { mayChoose } from './sessions/resumeQuestion';

const waits = {
	// How long a session being opened is given to come to its prompt box, or to a question
	openingMs: 90_000,
	// A question, or words in the prompt box, still there after this long are what holds a prompt up
	heldMs: 3000,
	// Typed in, a prompt leaves the box once its Enter is taken: how long that's given
	enteredMs: 5000,
};
// No sooner than its Enter has been pressed (see claudeInbox.js)
const ENTERED_AFTER_MS = 600;
const POLL_MS = 200;

export const setLandingWaits = given => Object.assign(waits, given);

// Claude Code's question on resuming as another session is shown it, each option saying whether it's that session's to
// choose (`yours`); null when it isn't asked
export const resumeAsked = id => {
	const session = runningSession(id);

	session?.noticeQuestion();

	const asked = session?.resumeQuestion();

	return asked
		? {
				details: asked.details,
				question: asked.question,
				options: asked.options.map(option => ({ key: option.key, label: option.label, yours: mayChoose(option) })),
			}
		: null;
};

// What Claude Code asks a session before it takes its first prompt, as another session is shown it: a person's to
// answer, so with no choices. null when nothing is.
export const startAsked = id => {
	const session = runningSession(id);

	session?.noticeQuestion();

	const asked = session?.startQuestion();

	return asked ? { question: asked.question, details: asked.details } : null;
};

// Follows a session just started until it's on its prompt, or something holds it up: { landed }, { held: { why } }
// for a question asked first ('starting') or Claude not being up yet ('opening'), or { ended }
export const startLanding = async id => {
	for (const giveUp = Date.now() + waits.openingMs; ; await Bun.sleep(POLL_MS)) {
		const session = runningSession(id);

		if (!session || session.ended) return { ended: true };
		if (startAsked(id)) return { held: { why: 'starting' } };
		if (session.opened || session.busy || statusOf(id) === 'working') return { landed: true };
		if (Date.now() >= giveUp) return { held: { why: 'opening' } };
	}
};

const entered = async session => {
	await Bun.sleep(ENTERED_AFTER_MS);
	for (const until = Date.now() + waits.enteredMs; Date.now() < until; await Bun.sleep(POLL_MS)) {
		if (session.ended) return { ended: true };
		if (!session.promptDraft()) return { landed: true };
	}

	return { held: { why: 'unentered' } };
};

// What holds a prompt up now: Claude's question on resuming ('resume'), another question of Claude's, whose words
// stay the person's ('question'), what someone is typing ('draft'), or Claude not being up yet ('opening')
const holding = (id, session) => {
	const asking = resumeAsked(id);

	if (asking) return { why: 'resume', asking };
	if (statusOf(id) === 'waiting') return { why: 'question' };

	return { why: session.promptDraft() ? 'draft' : 'opening' };
};

// Follows a message in a session's inbox (its id, or null when it was typed in at once) until it's in, or something
// holds it up: { landed }, { held: { why, asking } } with the message still kept to be typed in, or { ended } when the
// session went, and the message with it
export const promptLanding = async (id, messageId) => {
	const giveUp = Date.now() + waits.openingMs;
	let since = Date.now();
	let last;

	for (;;) {
		const session = runningSession(id);

		if (!session || session.ended) return { ended: true };
		if (!waitingMessages(id).some(message => message.id === messageId)) return entered(session);

		const held = holding(id, session);

		if (held.why !== last) since = Date.now();
		last = held.why;

		const settled = held.why === 'resume' || (held.why !== 'opening' && Date.now() - since >= waits.heldMs);

		if (settled || Date.now() >= giveUp) return { held };
		await Bun.sleep(POLL_MS);
	}
};
