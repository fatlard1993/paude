import { expect, test } from 'bun:test';

import { layOut } from './plan';
import {
	CABINET_W,
	UNIT,
	cabinetAt,
	drawScreen,
	drawSeat,
	furnish,
	loungeDepth,
	loungeWidth,
	televisionAt,
} from './station';

// Every pixel a screen is drawn with, as { x, y, w, h }
const painted = (area, screen) => {
	const rects = [];
	const ctx = { fillRect: (x, y, w, h) => rects.push({ x, y, w, h }) };

	for (const time of [0, 0.3, 0.6, 1.1]) drawScreen(ctx, area, { hue: 200, seed: 0.4, time, ...screen });

	return rects;
};

test("what a screen shows stays on it, a grey's monitor and a short-lived one's laptop alike", () => {
	const kinds = ['work', 'terminal', 'think', 'send', 'ask', 'news', 'limit', 'idle'];

	for (const area of [
		{ x: 100, y: 50, w: 15, h: 11 },
		{ x: 100, y: 50, w: 8, h: 6 },
	])
		for (const kind of kinds)
			for (const { x, y, w, h } of painted(area, { kind })) {
				expect(x).toBeGreaterThanOrEqual(area.x);
				expect(y).toBeGreaterThanOrEqual(area.y);
				expect(x + w).toBeLessThanOrEqual(area.x + area.w);
				expect(y + h).toBeLessThanOrEqual(area.y + area.h);
			}
});

test("a started session's terminal at the bridge's first row has its antenna whole under the ceiling, past which nothing is lit", () => {
	const { bridge } = layOut({ bays: [{ name: 'one', hue: 40, seated: 1, sessions: ['here/a'] }], engines: [] });
	const [island] = bridge.islands;
	const drop = island.y - island.row * bridge.pitch + 0.2 - bridge.y;
	const drawn = antenna => {
		const rects = [];
		const ctx = { fillRect: (x, y, w, h) => rects.push({ x, y, w, h }) };

		drawSeat(ctx, { x: 100, y: 100 }, { screen: { kind: 'off' }, time: 0, seed: 0, antenna });

		return rects;
	};
	const added = drawn('#fff').slice(drawn(undefined).length);

	expect(added.length).toBeGreaterThan(0);
	// The room's top and the seat's foot are each rounded to a pixel, so may stand one nearer than laid
	for (const { y } of added) expect(100 - y).toBeLessThanOrEqual(Math.floor(drop * UNIT.y + 1e-9) - 1);
});

test("the lounge has the same two plants, one either side of its TV, whatever its size and wherever it's laid, clear of its cabinets", () => {
	for (const count of [1, 3, 8, 12])
		for (const cabinets of [0, 1, 4, 8, 14])
			for (const x of [-4, 0.65, 3.3]) {
				const lounge = { count, x, y: 0, w: loungeWidth(count, cabinets), d: loungeDepth(count, cabinets) };
				const plants = furnish(lounge);
				const { x: middle } = televisionAt(lounge);

				expect(plants.map(plant => [plant.sprite, (plant.x - middle).toFixed(2)])).toEqual([
					['tallPlant', '-1.20'],
					['tallPlant', '1.20'],
				]);
				for (const plant of plants) {
					expect(plant.x - 0.25).toBeGreaterThan(lounge.x - 0.1);
					expect(plant.x + 0.25).toBeLessThan(lounge.x + lounge.w);
					for (let index = 0; index < cabinets; index++)
						expect(Math.abs(cabinetAt(lounge, index).x - plant.x)).toBeGreaterThan(CABINET_W / 2 + 0.3);
				}
			}
});
