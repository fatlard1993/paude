import { mkdtemp } from 'fs/promises';
import os from 'os';
import path from 'path';
import { beforeEach, expect, test } from 'bun:test';

import {
	freeWhatIsDone,
	initClashSettle,
	isMoving,
	leftBetween,
	leftNotice,
	letOneHaveIt,
	mayEnter,
	split,
} from './clashSettle';
import { clashNotice } from './clashTalk';

const keeper = { id: 'keeper', title: 'Cart total', cwd: '/w/shop' };
const leaver = { id: 'leaver', title: 'Tax rules', cwd: '/w/shop' };
const FILE = '/w/shop/src/total.js';
let data;
let asked;
const ask = async (id, { prompt }) => asked.push([id, prompt]);
const world = more => ({
	isRunning: () => true,
	exists: async () => true,
	isChanging: async () => true,
	ask,
	...more,
});

const init = async () => (await initClashSettle(data, world()))();

beforeEach(async () => {
	data = await mkdtemp(path.join(os.tmpdir(), 'paude-clash-'));
	asked = [];
	await init();
	await letOneHaveIt({ keeper, leaver, files: [FILE], ask });
});

test('one has the file: the other is told to leave it, and it is no clash of theirs meanwhile, a restart included', async () => {
	expect(asked.map(([id]) => id)).toEqual(['leaver', 'keeper']);
	expect(asked[0][1]).toContain('src/total.js');
	expect(asked[0][1]).toContain('"Cart total" is to have it');
	await init();
	expect(leftBetween('keeper', 'leaver', FILE)).toBe(true);
	expect(leftBetween('leaver', 'keeper', FILE)).toBe(true);
	expect(leftBetween('keeper', 'someone', FILE)).toBe(false);
	expect(leftNotice('leaver', '/w/shop', [FILE])).toContain('src/total.js');
	expect(leftNotice('keeper', '/w/shop', [FILE])).toBeNull();
});

test('the file is its again once the keeper is done there, and a later clash over it is news', async () => {
	const collide = () => clashNotice({ editor: keeper, file: FILE, others: [leaver] });

	collide();
	expect(collide()).toBeNull();
	asked = [];
	// Still at it, then not to be told
	await freeWhatIsDone(world());
	await freeWhatIsDone(world({ isChanging: async () => null }));
	expect(asked).toEqual([]);

	await freeWhatIsDone(world({ isChanging: async () => false }));
	expect(asked).toEqual([['leaver', expect.stringContaining('committed or gone')]]);
	expect(leftBetween('keeper', 'leaver', FILE)).toBe(false);
	expect(collide()).toBeTruthy();
	// Told once
	await freeWhatIsDone(world({ isChanging: async () => false }));
	expect(asked).toHaveLength(1);
});

test('a keeper that ended frees it, with word its change may be uncommitted; a leaver not running is told when it is', async () => {
	asked = [];
	await freeWhatIsDone(world({ isRunning: () => false }));
	expect(asked).toEqual([]);
	await freeWhatIsDone(world({ isRunning: id => id === 'leaver' }));
	expect(asked).toEqual([['leaver', expect.stringContaining('uncommitted')]]);
});

test('a leaver that was deleted is waited on no more', async () => {
	await freeWhatIsDone(world({ isRunning: () => false, exists: async () => false }));
	expect(leftBetween('keeper', 'leaver', FILE)).toBe(false);
});

test('split: the mover takes its changes out before it goes, and may enter only the worktree made for it', async () => {
	asked = [];
	await split({
		mover: leaver,
		stayer: keeper,
		files: [FILE],
		make: async () => ({ path: '/w/shop/.paude/worktrees/tax', branch: 'tax' }),
		ask,
	});

	const [[mover, prompt], [stayer]] = asked;

	expect([mover, stayer]).toEqual(['leaver', 'keeper']);
	expect(prompt.indexOf('take those same changes back out')).toBeLessThan(prompt.indexOf('EnterWorktree'));
	expect(mayEnter('leaver', '/w/shop/.paude/worktrees/tax/')).toBe(true);
	expect(mayEnter('leaver', '/w/shop')).toBe(false);
	expect(mayEnter('keeper', '/w/shop/.paude/worktrees/tax')).toBe(false);
	expect(isMoving('leaver')).toBe(true);
});

test("a worktree that couldn't be made leaves nobody moving and nobody told", async () => {
	asked = [];
	await expect(
		split({ mover: keeper, stayer: leaver, files: [FILE], make: () => Promise.reject(new Error('no')), ask }),
	).rejects.toThrow('no');
	expect(isMoving('keeper')).toBe(false);
	expect(asked).toEqual([]);
});
