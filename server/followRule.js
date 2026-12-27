import { globMatcher } from '../shared/globs';

// Which sessions a watch's check follows by rule, and what in them wakes it: a check's `sessions` in its watch.json
export const EVENTS = ['turn', 'question', 'error', 'silence'];
export const SILENCE_MINUTES = 30;
const NAMED_BY = ['project', 'title', 'branch'];
const LEAST_SILENCE = 5;

const listed = value => [value].flat();

// { on, silence, project, title, branch } as written, checked; throws saying what's wrong with it
export const readRule = given => {
	if (typeof given !== 'object' || given === null || Array.isArray(given))
		throw new Error('"sessions" is an object: {} follows only those chosen by hand');

	const { on = EVENTS, silence = SILENCE_MINUTES, ...by } = given;
	const unknown = Object.keys(by).filter(key => !NAMED_BY.includes(key));

	if (unknown.length)
		throw new Error(`"sessions" has no ${unknown.join(', ')}: it takes ${NAMED_BY.join(', ')}, on and silence`);
	if (!listed(on).length || !listed(on).every(event => EVENTS.includes(event)))
		throw new Error(`"on" is any of ${EVENTS.join(', ')}`);
	if (!Number.isFinite(silence) || silence < LEAST_SILENCE)
		throw new Error(`"silence" is in minutes, ${LEAST_SILENCE} or more`);
	for (const [key, value] of Object.entries(by))
		if (!listed(value).length || !listed(value).every(each => typeof each === 'string' && each.trim()))
			throw new Error(`"${key}" is a name or a list of them, * standing for anything`);

	return { on: listed(on), silence, ...by };
};

const matches = (patterns, value) =>
	Boolean(value) && listed(patterns).some(pattern => globMatcher(pattern.toLowerCase())?.(value.toLowerCase()));

// Whether the rule takes in a session, { project, title, branch }: everything it names has to match. One naming
// nothing takes in none.
export const ruleTakes = (rule, session) => {
	const named = NAMED_BY.filter(key => rule[key] !== undefined);

	return named.length > 0 && named.every(key => matches(rule[key], session[key]));
};

// A rule in a few words, for a list
export const ruleWords = rule => {
	const named = NAMED_BY.filter(key => rule[key] !== undefined).map(key => `${key} ${listed(rule[key]).join(' or ')}`);

	return `${named.length ? `sessions by ${named.join(', ')}` : 'sessions chosen by hand'}, on ${rule.on
		.map(event => (event === 'silence' ? `${rule.silence}m of silence` : event))
		.join(', ')}`;
};
