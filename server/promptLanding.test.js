import { mkdtemp } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { initActivity, setStatus } from './activity';
import { askClaude, initClaudeInbox, waitingMessages } from './claudeInbox';
import { promptLanding, resumeAsked, setLandingWaits } from './promptLanding';
import { runningSession, setClaudePath, startSession, stopSession } from './sessions/running';

let cwd;

beforeAll(async () => {
	cwd = await mkdtemp(path.join(os.tmpdir(), 'paude-landing-'));
	await initActivity(cwd);
	await initClaudeInbox(cwd);
	setLandingWaits({ heldMs: 400, enteredMs: 400 });
	setClaudePath(path.join(import.meta.dir, 'sessions', 'fixtures', 'fake-claude.js'));
});

afterAll(() => setLandingWaits({ heldMs: 3000, enteredMs: 5000 }));

// A running session whose prompt box holds what's given, asking nothing about resuming
const withBox = draft => {
	const session = startSession(cwd);
	const box = { draft };

	session.promptDraft = () => box.draft;

	return { id: session.id, box };
};

test("a prompt held by a question of Claude's own says only that, none of its words, and stays kept", async () => {
	const { id } = withBox(null);

	await setStatus(id, 'waiting');

	const message = await askClaude(id, { prompt: 'carry on', from: 'asker' });

	expect(await promptLanding(id, message)).toEqual({ held: { why: 'question' } });
	expect(resumeAsked(id)).toBeNull();
	expect(waitingMessages(id)).toEqual([{ id: message, prompt: 'carry on', from: 'asker' }]);
	await stopSession(id);
});

test("someone's own words in the prompt box hold it, and cleared, it lands; a session that ends takes it along", async () => {
	const { id, box } = withBox('half a tho');
	const message = await askClaude(id, { prompt: 'carry on' });

	expect(await promptLanding(id, message)).toEqual({ held: { why: 'draft' } });
	box.draft = '';
	expect(await promptLanding(id, message)).toEqual({ landed: true });

	box.draft = 'more';

	const last = await askClaude(id, { prompt: 'and again' });
	const landing = promptLanding(id, last);

	await stopSession(id);
	expect(runningSession(id)).toBeUndefined();
	expect(await landing).toEqual({ ended: true });
});

test('typed in but still in the prompt box, it is not called landed', async () => {
	const { id, box } = withBox('');

	expect(await askClaude(id, { prompt: 'carry on' })).toBeNull();
	box.draft = '[Pasted text #1]';
	expect(await promptLanding(id, null)).toEqual({ held: { why: 'unentered' } });
	await stopSession(id);
});
