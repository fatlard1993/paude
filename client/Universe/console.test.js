import { expect, test } from 'bun:test';

import { MARGIN, fitFont, roomFor } from './fitFont';

// Fitted again and again as the panel would, each time drawn at the font the last fit chose: the fonts it goes through
const fitsOver = ({ widthAt, room, height = 600 }) => {
	let state = { font: 14, tooBig: Infinity };
	const fonts = [];

	for (let fit = 0; fit < 50; fit++) {
		state = fitFont({
			size: state.font,
			drawn: { width: widthAt(state.font), height: state.font * 30 * 0.5 },
			room,
			height,
			tooBig: state.tooBig,
		});
		fonts.push(state.font);
	}

	return fonts;
};

test("the docked terminal's font settles where its drawn width doesn't grow in step with its size", () => {
	// Drawn narrower than its size predicts up to 11 and wider past it: by the arithmetic alone, 11 fits and estimates 13,
	// and 13 overflows and estimates 11, so it swung between them for ever
	const widthAt = font => (font <= 11 ? font * 63.6 : font * 73);
	const fonts = fitsOver({ widthAt, room: 860 });
	const settled = fonts.at(-1);

	expect(new Set(fonts.slice(-10)).size).toBe(1);
	expect(widthAt(settled)).toBeLessThanOrEqual(860 - MARGIN);
});

test('a font that fits is kept, and one that fits better is grown to', () => {
	expect(fitsOver({ widthAt: font => font * 60, room: 900 }).at(-1)).toBe(14);
	expect(fitsOver({ widthAt: font => font * 80, room: 900 }).at(-1)).toBe(11);
});

test("the docked terminal fills its panel's width but for the screen's padding, as on a phone, never a wider strip at the right", () => {
	expect(fitFont({ size: 13, drawn: { width: 888, height: 300 }, room: 900, height: 600 }).font).toBe(13);
});

test('typed into, the panel claims as much as fills it: half the stage or as dragged, kept within the stage, never under 80 by 24', () => {
	const at = { least: 620, chrome: 40, height: 800, cell: { width: 7, height: 15 }, size: 13 };
	const across = ({ cols }) => cols * 7 + 40 + MARGIN;

	// Half a wide stage
	const half = roomFor({ ...at, stage: 2000 });

	expect(across(half)).toBeLessThanOrEqual(1000);
	expect(across(half)).toBeGreaterThan(1000 - 7);
	expect(half.rows).toBe(Math.floor((800 - 8) / 15));
	// Dragged wider than the stage allows: kept to the stage less its margin
	expect(across(roomFor({ ...at, stage: 1200, sized: true, width: 5000 }))).toBeLessThanOrEqual(1200 - 32);
	// A narrow stage and a short panel: no smaller than a usual terminal
	expect(roomFor({ ...at, stage: 500, height: 100 })).toEqual({ cols: 80, rows: 24 });
	// Drawn at another font, laid out for the panel's own
	expect(roomFor({ ...at, stage: 2000, cell: { width: 14, height: 30 }, size: 26 })).toEqual(half);
});

test("on a phone the panel claims the columns that fit the drawer's width at its own font, however few, not 80 cut off at the right", () => {
	const at = { least: 620, chrome: 0, height: 400, cell: { width: 7, height: 15 }, size: 13, narrow: true };
	const phone = roomFor({ ...at, stage: 366 });

	// Filling the drawer but for the screen's padding: a wide screen's margin left there read as the terminal too short
	expect(phone.cols * 7 + MARGIN).toBeLessThanOrEqual(366);
	expect(phone.cols * 7 + MARGIN).toBeGreaterThan(366 - 7);
	expect(phone.cols).toBeLessThan(80);
	expect(phone.rows).toBe(Math.floor((400 - 8) / 15));
	// And the font may go smaller there than on a wide screen before it gives up and scrolls across, fitted to its
	// columns alone: rows too many for the drawer go off the top rather than shrinking it past reading
	expect(fitFont({ size: 6, drawn: { width: 170, height: 400 }, room: 400, height: 150, narrow: true }).font).toBe(13);
	expect(fitFont({ size: 8, drawn: { width: 480, height: 100 }, room: 400, height: 600, narrow: true }).font).toBe(6);
	expect(fitFont({ size: 8, drawn: { width: 480, height: 100 }, room: 400, height: 600 }).font).toBe(8);
	// Its columns drawn just inside the drawer at its font, that font is kept rather than shrunk a size for a margin
	expect(fitFont({ size: 13, drawn: { width: 388, height: 300 }, room: 400, height: 600, narrow: true }).font).toBe(13);
});
