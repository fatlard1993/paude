import { expect, test } from 'bun:test';

import { EVENTS, readRule, ruleTakes, ruleWords } from './followRule';

const session = { project: 'api-users', title: 'Fix the login', branch: 'fix/login' };

test('a rule takes in a session that matches everything it names, whatever the case', () => {
	expect(ruleTakes(readRule({ project: 'api-*' }), session)).toBe(true);
	expect(ruleTakes(readRule({ project: ['app', 'api-*'], title: '*LOGIN*' }), session)).toBe(true);
	expect(ruleTakes(readRule({ project: 'api-*', title: 'docs*' }), session)).toBe(false);
	expect(ruleTakes(readRule({ branch: 'fix/*' }), session)).toBe(true);
	expect(ruleTakes(readRule({ branch: 'fix/*' }), { ...session, branch: undefined })).toBe(false);
});

test('one that names nothing takes in none, and wakes on everything', () => {
	expect(ruleTakes(readRule({}), session)).toBe(false);
	expect(readRule({}).on).toEqual(EVENTS);
	expect(ruleWords(readRule({}))).toBe('sessions chosen by hand, on turn, question, error, 30m of silence');
});

test('one that is not right says what', () => {
	expect(() => readRule([])).toThrow('"sessions" is an object');
	expect(() => readRule({ projects: 'app' })).toThrow('"sessions" has no projects');
	expect(() => readRule({ on: ['stop'] })).toThrow('"on" is any of turn, question, error, silence');
	expect(() => readRule({ silence: 1 })).toThrow('5 or more');
	expect(() => readRule({ project: [''] })).toThrow('"project" is a name');
});
