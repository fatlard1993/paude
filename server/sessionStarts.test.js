import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { expect, test } from 'bun:test';

import { initActivity } from './activity';
import {
	askToStart,
	initSessionStarts,
	pageFromElsewhere,
	recordStart,
	startAsking,
	startedHere,
	startedHereFrom,
	withdrawStart,
} from './sessionStarts';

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
});

test("a session's parent here is the one that started it on this paude, not one on another, and its children here those it started", async () => {
	await initSessionStarts(await mkdtemp(join(tmpdir(), 'paude-lineage-')));
	await recordStart('child', { from: 'parent', by: 'Alex' });
	await recordStart('visitor', { from: 'far', by: 'Alex', fromServer: { id: 'x', name: 'there' } });

	expect(startedHereFrom('child')).toBe('parent');
	expect(startedHereFrom('visitor')).toBeUndefined();
	expect(startedHereFrom('nobody')).toBeUndefined();
	expect(startedHere('parent')).toBe(true);
	// The id another paude's session goes by there could be one here: it started nothing here
	expect(startedHere('far')).toBe(false);
	expect(startedHere('child')).toBe(false);
});
