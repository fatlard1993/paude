import { address, failed, shown } from './sessionStart';

// What another session's screen shows now, read from inside a session: paude keeps a copy of every screen it runs, so
// nothing attaches to the session, resizes it or types in it.

export const SCREEN_USAGE = `paude screen [<paude>:]<session-id> [--json]
  From inside a paude session: what that session's screen shows right now, without attaching to it, resizing it or
  typing in it. Asks no one. Any session on this paude; on another, one this session started or was started from.
  A session that isn't running has no screen: that's an error, naming its transcript. --json for a script:
  { session, cols, rows, lines }.`;

// { id, json }, or { error }
export const parseScreen = args => {
	const ids = args.filter(arg => arg !== '--json');
	const unknown = ids.find(arg => arg.startsWith('-'));

	if (unknown) return { error: `Not understood: ${unknown}` };
	if (ids.length !== 1) return { error: 'Say which one session to look at' };

	return { id: ids[0], json: args.includes('--json') };
};

export const showScreen = async args => {
	const { id, json, error } = parseScreen(args);

	if (error) throw new Error(`${error}\n\n${SCREEN_USAGE}`);

	const response = await fetch(`${address()}/screen?of=${encodeURIComponent(id)}`);

	if (!response.ok) throw await failed(response);

	const screen = await response.json();

	if (json) return console.log(JSON.stringify(screen));

	console.log(`${shown(screen.session)}\n  screen:     ${screen.cols}x${screen.rows}, as it is now\n`);
	console.log(screen.lines.join('\n'));
};
