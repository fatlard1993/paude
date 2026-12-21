import { claudeCommand } from './sessions/running';
import { serverName } from './serverSettings';

// A session started while Claude Code's login has gone stale sits at Claude's own login screen, its prompt never
// read, with nothing on paude's page to say why; such a start is refused instead, saying what to do
export class ClaudeLoggedOut extends Error {}

const LOGGED_IN_FOR_MS = 30 * 1000;

const readStatus = async command => {
	const status = Bun.spawn([command, 'auth', 'status', '--json'], { stdout: 'pipe', stderr: 'ignore' });

	return JSON.parse(await new Response(status.stdout).text());
};

// true, false, or null when Claude can't say (an older Claude without `auth status`, say), which starts as before.
// A login is believed for a while; a logout never is, so a /login counts at once. Asked at once by many starts, Claude
// is asked once.
export const loginChecker = ({ status = () => readStatus(claudeCommand()), now = Date.now } = {}) => {
	let loggedInAt = -Infinity;
	let asking = null;

	return () => {
		if (now() - loggedInAt < LOGGED_IN_FOR_MS) return Promise.resolve(true);

		asking ??= status()
			.then(({ loggedIn, loginExpiresAt }) => {
				if (typeof loggedIn !== 'boolean') return null;

				// A login past its time limit is still reported as logged in, while every request fails asking for /login
				return loggedIn && !(Date.parse(loginExpiresAt) <= now());
			})
			.catch(() => null)
			.then(loggedIn => {
				if (loggedIn) loggedInAt = now();
				asking = null;

				return loggedIn;
			});

		return asking;
	};
};

const claudeLoggedIn = loginChecker();

export const loggedOutMessage = name =>
	`Claude Code isn't logged in on ${name || 'this machine'}: run claude there and type /login, then try again.`;

export const assertClaudeLoggedIn = async (loggedIn = claudeLoggedIn) => {
	if ((await loggedIn()) === false) throw new ClaudeLoggedOut(loggedOutMessage(await serverName().catch(() => '')));
};
