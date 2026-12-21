// Which sessions are watches' own, by the watch's name: each built-in watch's and each defined
// watch's, as each watch sets it, for a session's summary to say so without reaching into the watches themselves
const sessions = new Map();

export const PULL_REQUESTS = 'pull-requests';
export const REVIEWS = 'reviews';
export const BUILT_IN = [PULL_REQUESTS, REVIEWS];
// What `paude watch` takes as its own word rather than a watch's name
export const WATCH_WORDS = ['list', 'new', 'set', 'on', 'off', 'ignore'];

export const setWatchSession = (watch, id) => (id ? sessions.set(watch, id) : sessions.delete(watch));

export const watchOfSession = id => [...sessions].find(([, session]) => session === id)?.[0] ?? null;
