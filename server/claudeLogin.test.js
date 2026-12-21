import { expect, test } from 'bun:test';

import { ClaudeLoggedOut, assertClaudeLoggedIn, loggedOutMessage, loginChecker } from './claudeLogin';

const counted = answer => {
	const status = async () => {
		status.asked += 1;

		return answer();
	};

	status.asked = 0;

	return status;
};

test('a burst of starts asks Claude once', async () => {
	const status = counted(() => ({ loggedIn: false }));
	const loggedIn = loginChecker({ status });

	expect(await Promise.all(Array.from({ length: 9 }, () => loggedIn()))).toEqual(Array(9).fill(false));
	expect(status.asked).toBe(1);
});

test('a logout is asked again every time, so a /login counts at once', async () => {
	let loggedInNow = false;
	const status = counted(() => ({ loggedIn: loggedInNow }));
	const loggedIn = loginChecker({ status, now: () => 0 });

	expect(await loggedIn()).toBe(false);
	loggedInNow = true;
	expect(await loggedIn()).toBe(true);
	expect(status.asked).toBe(2);
});

test('a login is believed for 30 seconds', async () => {
	let clock = 0;
	const status = counted(() => ({ loggedIn: true }));
	const loggedIn = loginChecker({ status, now: () => clock });

	await loggedIn();
	clock = 29_999;
	await loggedIn();
	expect(status.asked).toBe(1);
	clock = 30_000;
	await loggedIn();
	expect(status.asked).toBe(2);
});

test('a login past its time limit is a logout, though Claude still calls it logged in', async () => {
	const at = Date.parse('2026-12-20T16:00:00Z');
	const status = expires => async () => ({ loggedIn: true, loginExpiresAt: expires });

	expect(await loginChecker({ status: status('2026-12-20T15:59:59Z'), now: () => at })()).toBe(false);
	expect(await loginChecker({ status: status('2027-01-17T08:03:52Z'), now: () => at })()).toBe(true);
	expect(await loginChecker({ status: status(undefined), now: () => at })()).toBe(true);
});

test("a Claude that can't say starts as before", async () => {
	expect(await loginChecker({ status: async () => ({}) })()).toBeNull();
	expect(await loginChecker({ status: () => Promise.reject(new Error('unknown command')) })()).toBeNull();
	await assertClaudeLoggedIn(async () => null);
});

test('a logged-out Claude refuses the start, saying what to do', async () => {
	const refused = assertClaudeLoggedIn(async () => false);

	await expect(refused).rejects.toBeInstanceOf(ClaudeLoggedOut);
	expect(loggedOutMessage('workbook')).toBe(
		"Claude Code isn't logged in on workbook: run claude there and type /login, then try again.",
	);
});
