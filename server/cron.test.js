import { expect, test } from 'bun:test';

import { parseCron } from './cron';

const at = (text, hour, minute) =>
	new Date(`${text}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`);

test('lists, ranges and weekdays, in local time', () => {
	const sweep = parseCron('4,34 6-17 * * 1-5');

	// 2026-12-18 is a Friday, 2026-12-19 a Saturday
	expect(sweep.matches(at('2026-12-18', 6, 4))).toBe(true);
	expect(sweep.matches(at('2026-12-18', 17, 34))).toBe(true);
	expect(sweep.matches(at('2026-12-18', 18, 4))).toBe(false);
	expect(sweep.matches(at('2026-12-18', 10, 5))).toBe(false);
	expect(sweep.matches(at('2026-12-19', 10, 4))).toBe(false);
	expect(parseCron('7,37 0-5,18-23 * * *').matches(at('2026-12-19', 23, 37))).toBe(true);
	expect(parseCron('7,37 6-17 * * 0,6').matches(at('2026-12-19', 6, 7))).toBe(true);
});

test('steps, and Sunday as 0 or 7', () => {
	expect(parseCron('*/15 * * * *').matches(at('2026-12-18', 3, 45))).toBe(true);
	expect(parseCron('*/15 * * * *').matches(at('2026-12-18', 3, 46))).toBe(false);
	// 2026-12-20 is a Sunday
	expect(parseCron('0 9 * * 7').matches(at('2026-12-20', 9, 0))).toBe(true);
});

test('both day fields restricted: either matches, as cron has it', () => {
	const firstOrMonday = parseCron('0 9 1 * 1');

	// 2026-12-01 a Tuesday; 2026-12-21 a Monday
	expect(firstOrMonday.matches(at('2026-12-01', 9, 0))).toBe(true);
	expect(firstOrMonday.matches(at('2026-12-21', 9, 0))).toBe(true);
	expect(firstOrMonday.matches(at('2026-12-22', 9, 0))).toBe(false);
});

test("what isn't a schedule says why", () => {
	expect(() => parseCron('* * *')).toThrow('five fields');
	expect(() => parseCron('61 * * * *')).toThrow('"61"');
	expect(() => parseCron('*/0 * * * *')).toThrow('"*/0"');
});
