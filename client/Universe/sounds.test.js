import { expect, test } from 'bun:test';

import { CUES, LOOPS, due } from './sounds';
import Ship, { hear } from './scene';

test("what happens at a session's seat sounds there: a beep as it asks, its skull squeezed, sparks", () => {
	const ship = new Ship();
	const was = { status: 'working', context: { fill: 0.9 }, faultAgo: 60_000 };

	expect(
		ship.soundsOf(was, { status: 'waiting', context: { fill: 0.1 }, faultAgo: 1000, clashes: [{ with: 'b' }] }),
	).toEqual(['beep', 'squeeze', 'sparks']);
	// A turn done, its tests failing, a usage limit: each already seen on the ship, none a sound of its own
	expect(ship.soundsOf(was, { ...was, faultAgo: 61_000, tested: { state: 'failing' }, limit: {} })).toEqual([]);
	for (const name of ['beep', 'squeeze', 'sparks', 'press', 'can', 'hatch'])
		expect(CUES[name]?.length).toBeGreaterThan(0);
});

test('a machine sounds while it moves, with a cue as it starts and as it comes to rest, and nothing at first sight', () => {
	const at = { x: 0, y: 0 };
	const door = value => [{ key: 'door:hold', sound: 'door', value, at }];
	const first = hear(new Map(), door(0.5));

	expect(first.loops.size).toBe(0);
	expect(first.cues).toEqual([]);

	const shut = hear(first.now, door(0.5));
	const opening = hear(shut.now, door(0.6));
	const open = hear(opening.now, door(0.7));
	const resting = hear(open.now, door(0.7));

	expect(shut.loops.size).toBe(0);
	expect([...opening.loops.keys()]).toEqual(['door:hold']);
	expect(opening.cues.map(({ sound }) => sound)).toEqual(['door-start']);
	expect(open.cues).toEqual([]);
	expect(resting.loops.size).toBe(0);
	expect(resting.cues.map(({ sound }) => sound)).toEqual(['door-stop']);
	// Gone (null) is at rest, however it was
	expect(hear(open.now, door(null)).cues.map(({ sound }) => sound)).toEqual(['door-stop']);
	for (const name of ['crane', 'door', 'thrusters', 'gangway']) expect(LOOPS[name]?.length).toBeGreaterThan(0);
});

test('the tube makes a short sound as a part goes in and as it comes out, and no rush while it travels', () => {
	const at = { x: 0, y: 0 };
	const tube = value => [{ key: 'tube', sound: 'tube', value, at }];
	const first = hear(new Map(), tube(1));
	const going = hear(first.now, tube(2));
	const arrived = hear(going.now, tube(null));

	expect(going.cues.map(({ sound }) => sound)).toEqual(['tube-start']);
	expect(arrived.cues.map(({ sound }) => sound)).toEqual(['tube-stop']);
	expect(CUES['tube-start']?.length).toBeGreaterThan(0);
	expect(CUES['tube-stop']?.length).toBeGreaterThan(0);
	expect(LOOPS.tube).toBeUndefined();
});

test('a cue made again within moments is left out', () => {
	const sounded = new Map();

	expect(due('press', 1000, sounded)).toBe(true);
	expect(due('press', 1200, sounded)).toBe(false);
	expect(due('beep', 1200, sounded)).toBe(true);
	expect(due('press', 1300, sounded)).toBe(true);
});
