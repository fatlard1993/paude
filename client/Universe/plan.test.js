import { join } from 'path';

import { expect, test } from 'bun:test';

import { BRIEF_W, SUIT_HALF, clearOf, holdSpotAt, layOut, rowPitch } from './plan';

test('a ship laid again and again from where its islands stood keeps one shape: it never turns between two', async () => {
	// What a live ship gave the planner when it turned between two hulls at every answer, cut down to what still did
	// and its names replaced. Two islands kept a gap apart came out a hair short of it one way round and not the other;
	// the one that didn't fit went to its row's end, the bridge grew, the hull took a level, and the order the islands
	// are placed in, which goes by the hull's levels, turned back.
	const given = await Bun.file(join(import.meta.dir, 'planTurning.fixture.json')).json();
	const keptOf = bridge => Object.fromEntries(bridge.islands.map(({ key, row, at }) => [key, { row, at }]));
	const shapeOf = ({ building, bridge }) =>
		JSON.stringify([
			Object.values(building).map(value => value.toFixed(2)),
			bridge.islands.map(({ key, x, y }) => [key, x.toFixed(2), y.toFixed(2)]),
		]);
	let laid = layOut(structuredClone(given));
	const shapes = [];

	for (let turn = 0; turn < 8; turn++) {
		laid = layOut({ ...structuredClone(given), kept: keptOf(laid.bridge) });
		shapes.push(shapeOf(laid));
	}
	// Settled by the second laying, and the same from then on
	expect(new Set(shapes.slice(1)).size).toBe(1);
	// And every island a gap clear of its neighbours in its row
	for (const row of new Set(laid.bridge.islands.map(({ row }) => row))) {
		const inRow = laid.bridge.islands.filter(island => island.row === row).sort((a, b) => a.x - b.x);

		for (const [index, island] of inRow.slice(1).entries())
			expect(island.x - (inRow[index].x + inRow[index].w)).toBeGreaterThan(0);
	}
});

test("an island keeps its place from the aft wall when the rows change under it, and one at a row's start stays there", () => {
	const given = {
		bays: [
			{ name: 'one', sessions: ['local/a'], seated: 1 },
			{ name: 'two', sessions: ['local/b'], seated: 1 },
		],
		engines: [],
	};
	const first = layOut(structuredClone(given));
	const keptOf = bridge => Object.fromEntries(bridge.islands.map(({ key, row, at }) => [key, { row, at }]));
	const again = layOut({ ...structuredClone(given), kept: keptOf(first.bridge) });
	const places = ({ bridge }) => bridge.islands.map(({ key, row, x }) => [key, row, (x - bridge.x).toFixed(3)]);

	// Laid from itself, nothing moves; and where each stood is never before its row's start
	expect(places(again)).toEqual(places(first));
	for (const { at } of again.bridge.islands) expect(at).toBeGreaterThanOrEqual(0);

	// Kept a hair before the start, as arithmetic can leave it: still its place, not a new one found for it
	const nudged = Object.fromEntries(
		Object.entries(keptOf(first.bridge)).map(([key, { row, at }]) => [key, { row, at: at - 1e-12 }]),
	);

	expect(places(layOut({ ...structuredClone(given), kept: nudged }))).toEqual(places(first));
});

// A project split over islands is one block: its islands one above another down consecutive rows, each where the others
// are along them
const stackedAsOne = (bridge, name) => {
	const own = bridge.islands.filter(island => island.name === name).sort((a, b) => a.row - b.row);

	expect(own.length).toBeGreaterThan(1);
	own.forEach((island, index) => {
		expect(island.row).toBe(own[0].row + index);
		expect(island.x).toBeCloseTo(own[0].x, 5);
	});
};

test('a project split over islands has them stacked as one block, never cut where a row ends, laid fresh; laid again, nobody moves', () => {
	const bay = (name, count) => ({
		name,
		hue: 40,
		seated: count,
		sessions: Array.from({ length: count }, (_, n) => `${name}${n}`),
	});

	for (const before of [0, 1, 3, 4, 6]) {
		const bays = [
			...Array.from({ length: before }, (_, n) => bay(`small${n}`, 1)),
			bay('big', 15),
			...Array.from({ length: 6 }, (_, n) => bay(`after${n}`, n % 3 ? 1 : 4)),
		];
		const { bridge } = layOut({ bays });

		stackedAsOne(bridge, 'big');

		// Laid again from where they stood, every island where it was
		const kept = Object.fromEntries(bridge.islands.map(({ key, row, at }) => [key, { row, at }]));
		const again = layOut({
			bays,
			kept,
			held: { pitch: bridge.pitch, need: bridge.need, stern: bridge.stern, levels: bridge.levels },
		}).bridge;

		expect(again.islands.map(({ key, row, x }) => [key, row, x.toFixed(4)])).toEqual(
			bridge.islands.map(({ key, row, x }) => [key, row, x.toFixed(4)]),
		);
	}
});

test("the bridge holds still while it's watched: each island keeps its row and order, pushed along by one grown before it, never reshuffled", () => {
	const bay = (name, count, extra = []) => ({
		name,
		hue: 40,
		sessions: [...Array.from({ length: count }, (_, n) => `${name}${n}`), ...extra],
	});
	let bays = ['alpha', 'beta', 'gamma', 'delta', 'eps', 'zeta'].map((name, index) => bay(name, 1 + (index % 3)));
	let agents = {};
	let brief = {};
	const seated = () => bays.map(each => ({ ...each, seated: each.sessions.length }));
	let { bridge } = layOut({ bays: seated() });
	const changes = [
		() => (bays[0] = bay('alpha', 2)),
		() => bays.push(bay('omega', 1)),
		() => (agents = { beta0: 3 }),
		() => (bays[1] = bay('beta', 5)),
		() => {
			bays[2] = bay('gamma', 3, ['gamma-brief']);
			brief = { 'gamma-brief': true };
		},
		() => (bays[0] = bay('alpha', 10)),
		() => (agents = {}),
		() => (bays = bays.filter(({ name }) => name !== 'delta')),
	];

	for (const change of changes) {
		change();

		const before = new Map(bridge.islands.map(island => [island.key, island]));
		const kept = Object.fromEntries(bridge.islands.map(({ key, row, at }) => [key, { row, at }]));
		const next = layOut({
			bays: seated(),
			agents,
			brief,
			kept,
			held: { pitch: bridge.pitch, need: bridge.need, stern: bridge.stern, levels: bridge.levels },
		}).bridge;

		expect(next.pitch).toBeGreaterThanOrEqual(bridge.pitch - 1e-9);
		for (const island of next.islands) {
			const was = before.get(island.key);

			if (!was) continue;
			expect(island.row).toBe(was.row);
			// Only ever pushed along, never pulled back to fill a gap or sent to the row's other end
			expect(island.x - next.x).toBeGreaterThanOrEqual(was.x - bridge.x - 1e-6);
		}
		for (const row of new Set(next.islands.map(({ row }) => row))) {
			const order = islands =>
				islands.filter(island => island.row === row && before.has(island.key)).sort((a, b) => a.x - b.x);

			expect(order(next.islands).map(({ key }) => key)).toEqual(
				order(
					bridge.islands.map(island => ({ ...island, row: next.islands.find(({ key }) => key === island.key)?.row })),
				)
					.filter(island => island.row !== undefined)
					.map(({ key }) => key),
			);
		}
		// A project's new island under its first
		const alphas = next.islands.filter(({ name }) => name === 'alpha').sort((a, b) => a.row - b.row);

		if (alphas.length > 1 && !before.has(alphas[1].key)) {
			expect(alphas[1].row).toBe(alphas[0].row + 1);
			expect(alphas[1].x).toBeCloseTo(alphas[0].x, 5);
		}
		bridge = next;
	}
});

test("the bridge has as many rows as its height holds with each row's conduits fitting, not a few far apart", () => {
	const seats = index => 1 + ((index * 2) % 6);
	const bays = Array.from({ length: 21 }, (_, index) => ({
		name: `p${index}`,
		seated: seats(index),
		sessions: Array.from({ length: seats(index) }, (_, seat) => `p${index}-${seat}`),
	}));
	const { bridge } = layOut({ bays, checkouts: 7, lounge: { count: 20, cabinets: [] } });

	expect(rowPitch(bridge.islands)).toBeLessThanOrEqual(bridge.pitch + 1e-9);
	// Spacing the rows by what the last laying needed and laying them again ratcheted this one to four
	expect(bridge.rows).toBe(5);
});

test('the hold stacks its pods in tiers, four abreast, rather than running on along the deck', () => {
	const holdOf = checkouts => layOut({ bays: [{ name: 'p', seated: 1, sessions: ['p-0'] }], checkouts });
	const one = holdOf(1);
	const seven = holdOf(7);
	const spots = Array.from({ length: 7 }, (_, index) => holdSpotAt(seven.hold, index));

	expect(seven.hold.columns).toBe(4);
	expect(seven.hold.w).toBeCloseTo(holdOf(4).hold.w, 5);
	expect(seven.hold.d).toBeGreaterThan(one.hold.d);
	expect(seven.bridge.d).toBeGreaterThan(one.bridge.d);
	// The second tier above the first, each pod over the one in its column below
	expect(spots[4].x).toBeCloseTo(spots[0].x, 5);
	expect(spots[4].y).toBeLessThan(spots[0].y);
	spots.forEach(({ y }) => expect(y).toBeGreaterThan(seven.hold.y));
});

test("the MCP servers' bank is a column of the engine bay's own, wider for more servers rather than crowded, every rack inside it", () => {
	const engines = [{ key: 'local', name: 'local' }];
	const servers = count => Array.from({ length: count }, (_, index) => `mcp:server${index}`);
	const without = layOut({ engines });

	expect(without.uplinks).toBeUndefined();

	const banks = [1, 5, 12, 30].map(count => layOut({ engines, uplinks: servers(count) }));

	for (const [nth, { uplinks: bank, engineering, systems }] of banks.entries()) {
		// Between the systems and the trunk, in the engine bay, which grows by its width
		expect(bank.x).toBeGreaterThanOrEqual(Math.max(...Object.values(systems).map(({ x, w }) => x + w)) - 1e-9);
		expect(bank.x + bank.w).toBeLessThan(engineering.x + engineering.w);
		expect(engineering.w).toBeCloseTo(without.engineering.w + bank.w);
		// A rack for each server, each clear of the bank's sides and floor, none on another
		expect(bank.racks.map(({ key }) => key)).toEqual(servers([1, 5, 12, 30][nth]));
		for (const rack of bank.racks) {
			expect(rack.x - 0.25).toBeGreaterThan(bank.x);
			expect(rack.x + 0.25).toBeLessThan(bank.x + bank.w);
			expect(rack.y).toBeLessThan(bank.y + bank.d);
		}
		expect(new Set(bank.racks.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`)).size).toBe(bank.racks.length);
	}
	// More servers, a wider bank, never a deeper ship
	const widths = banks.map(({ uplinks }) => uplinks.w);

	expect(widths).toEqual([...widths].sort((a, b) => a - b));
	expect(widths.at(-1)).toBeGreaterThan(widths[0]);
	expect(banks.at(-1).building.bottom - banks.at(-1).building.top).toBeCloseTo(
		without.building.bottom - without.building.top,
	);
});

test("the machine's own sessions take room on their row as wide as they sit, so no island lands on them", () => {
	const bays = ['alpha', 'beta', 'gamma', 'delta', 'eps', 'zeta', 'eta', 'theta'].map((name, index) => ({
		name,
		hue: 40,
		sessions: Array.from({ length: 1 + (index % 4) }, (_, n) => `${name}${n}`),
	}));
	const home = ['watch', 'tidy'];

	for (const brief of [
		{ watch: true, tidy: true },
		{ watch: true, tidy: true, gamma0: true },
	]) {
		const { bridge } = layOut({ bays: bays.map(bay => ({ ...bay, seated: bay.sessions.length })), home, brief });
		const all = [...bridge.islands, ...bridge.spots];
		const own = bridge.spots.find(({ name }) => name === null);

		expect(own.w).toBeCloseTo(home.length * BRIEF_W, 5);
		for (const one of all)
			for (const other of all)
				if (one !== other && one.y === other.y)
					expect(one.x + one.w <= other.x + 1e-6 || other.x + other.w <= one.x + 1e-6).toBe(true);
	}
});

test("the machine's own ordinary sessions sit at an island of their own, only its short-lived ones on the floor", () => {
	const { bridge } = layOut({
		bays: [{ name: 'alpha', hue: 40, sessions: ['a0'], seated: 1 }],
		home: ['watch', 'tidy'],
		brief: { tidy: true },
	});
	const island = bridge.islands.find(({ name }) => name === null);

	expect(island.seats.map(({ key, floor }) => [key, Boolean(floor)])).toEqual([['watch', false]]);
	expect(bridge.floor.seats.map(({ key }) => key)).toEqual(['tidy']);
	expect(bridge.home).toEqual([island, bridge.floor]);
});

test('someone standing goes to the nearest place along a row that hides nothing taken, and stays on the bridge', () => {
	const taken = [
		{ left: 0, right: 4 },
		{ left: 4.8, right: 6 },
	];
	const hides = x => taken.some(({ left, right }) => x + SUIT_HALF > left && x - SUIT_HALF < right);

	// Clear already: where they meant to
	expect(clearOf(-2, taken)).toBe(-2);
	// Over the first island, nearer its left end: past that end
	expect(clearOf(1, taken)).toBe(-SUIT_HALF);
	// Nearer its right: in the gap after it, which fits a suit
	expect(clearOf(3.5, taken)).toBe(4 + SUIT_HALF);
	// Past the second island's end, where the bridge's wall would be: back the other way
	expect(clearOf(5.8, taken, { right: 6.1 })).toBe(4.8 - SUIT_HALF);
	for (const x of [0.5, 2, 3.9, 5, 5.9]) expect(hides(clearOf(x, taken, { left: -1, right: 7 }))).toBe(false);
	// Nowhere: none
	expect(clearOf(1, [{ left: -5, right: 5 }], { left: -4, right: 4 })).toBeNull();
});
