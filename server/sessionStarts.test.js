import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { expect, test } from 'bun:test';

import { initActivity } from './activity';
import { askToStart, initSessionStarts, pageFromElsewhere, startAsking, withdrawStart } from './sessionStarts';

test("another paude's page is shown only at an address that leads somewhere from here", () => {
	expect(pageFromElsewhere('https://40.160.139.189/#/sessions/a')).toBe('https://40.160.139.189/#/sessions/a');
	expect(pageFromElsewhere('https://dellbook.home/#/sessions/a')).toBe('https://dellbook.home/#/sessions/a');
	for (const page of ['http://127.0.0.1:8044/#/sessions/a', 'http://localhost:8044/#/sessions/a', 'http://[::1]:8044/'])
		expect(pageFromElsewhere(page)).toBeNull();
	expect(pageFromElsewhere('')).toBeNull();
});

test('the question to start one says the worktree and what it starts on', async () => {
	const data = await mkdtemp(join(tmpdir(), 'starts-'));

	await initActivity(data);
	await initSessionStarts(data);
	askToStart('asker', { project: 'app', prompt: 'Review it', worktree: 'review-12', worktreeFrom: '#12' });
	expect(startAsking('asker').details[0]).toBe('In app, in a new worktree, review-12, on #12:');
	withdrawStart('asker');
	await rm(data, { recursive: true, force: true });
});
