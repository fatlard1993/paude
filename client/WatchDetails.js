import { Component, List, Notify, styled } from '@vanilla-bean/components';
import { relativeTime } from '@vanilla-bean/components/utils/date';

import { getWatches, setWatch } from './api';
import { button, element, literal } from './dom';
import { PULL_REQUESTS, changeWords, needsYou, pullRequestName } from './watchWords';

// What a watch found and what it's set to, the same in the list of watches and beside the watch's session:
// `show(watch)` draws it. `changed` is told once a setting is saved; `remote`
// is the address of the paude it's on, when that's another.

const LATELY = 8;

const Sheet = styled(
	Component,
	({ colors, radius, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.md};

		.found {
			display: flex;
			flex-direction: column;
			gap: ${space.md};
		}

		h3 {
			margin: 0 0 ${space.xs};
			font-size: 0.85em;
			font-weight: normal;
			color: ${colors.alpha(colors.white, 0.6)};
		}

		.rows {
			margin: 0;
		}

		.rows li {
			padding: ${space.xs} 0;
			overflow-wrap: anywhere;
		}

		.rows a {
			color: inherit;
			text-decoration: none;
		}

		.rows a:hover {
			text-decoration: underline;
		}

		.quiet, .warn {
			display: block;
			margin-top: 2px;
			font-size: 0.85em;
			color: ${colors.alpha(colors.white, 0.6)};
		}

		.warn {
			color: ${colors.orange};
		}

		.logins, form {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: ${space.xs};
		}

		.logins button {
			padding: 2px ${space.sm};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.white, 0.1)};
			font-size: 0.85em;
		}

		form + form, .logins + form {
			margin-top: ${space.xs};
		}

		form input {
			flex: 1;
			min-width: 0;
			max-width: 24em;
		}
	`,
);

export const refusal = ({ body, response }) =>
	(typeof body === 'string' && body) || `the server answered ${response?.status ?? 'nothing'}`;

// { watches } or { why }, of this paude or the one at `remote`
export const readWatches = async remote => {
	const read = await getWatches(remote);

	return read.response?.ok ? { watches: read.body } : { why: refusal(read) };
};

// Turned on or off; whether it was, the reason said when it wasn't
export const turnWatch = async (watch, on, remote) => {
	if (on && watch.builtIn) new Notify({ intent: 'info', content: 'Reading GitHub first: several seconds.' });

	const turned = await setWatch(watch.name, { on }, remote);

	if (!turned.response?.ok)
		new Notify({
			intent: 'danger',
			content: `${watch.title} could not be turned ${on ? 'on' : 'off'}: ${refusal(turned)}.`,
		});

	return Boolean(turned.response?.ok);
};

// A titled list, or nothing when there's nothing in it
const section = (title, items) => {
	if (!items.length) return [];

	const node = element('section');

	node.append(element('h3', '', title), new List({ noStyle: true, addClass: 'rows', items }).elem);

	return [node];
};

const linkTo = (url, text) => Object.assign(element('a', '', text), { href: url, target: '_blank', rel: 'noopener' });

const stateOf = item =>
	[
		item.draft && 'draft',
		item.ci === 'failing' && `checks failing: ${item.failing.join(', ')}`,
		item.ci === 'pending' && 'checks running',
		item.merge === 'conflict' && 'conflicts',
		item.review === 'changes' && 'changes requested',
		item.review === 'approved' && 'approved',
		item.unresolved && `${item.unresolved} unresolved`,
	]
		.filter(Boolean)
		.join(' · ');

const askedBy = item => `by ${item.author}${item.reviewed === undefined ? '' : ', pushed since your review'}`;

const pullRequest = item => {
	const state = item.role === 'asked' ? askedBy(item) : stateOf(item);

	return [
		linkTo(item.url, pullRequestName(item)),
		...(state ? [element('span', needsYou(item) ? 'warn' : 'quiet', state)] : []),
	];
};

const gitHubSections = watch => [
	...section('Needs you', watch.items.filter(needsYou).map(pullRequest)),
	...section('Waiting on your review', watch.items.filter(({ role }) => role === 'asked').map(pullRequest)),
	...section('Open', watch.items.filter(item => item.role === 'mine' && !needsYou(item)).map(pullRequest)),
	...section(
		'Lately',
		watch.recent
			.slice(-LATELY)
			.reverse()
			.map(change => [
				linkTo(change.link ?? change.url, pullRequestName(change)),
				element(
					'span',
					'quiet',
					[
						changeWords(change),
						relativeTime(change.at),
						change.layer === 'look' && !change.typedAt && 'waiting for its session to be idle',
					]
						.filter(Boolean)
						.join(' · '),
				),
			]),
	),
];

const checkSections = watch =>
	Object.entries(watch.checks ?? {}).flatMap(([check, { cron, run, open }]) =>
		section(check, [
			[
				run?.error
					? element('span', 'warn', `failed ${relativeTime(run.at)}: ${run.error}`)
					: element('span', 'quiet', `${run ? `ran ${relativeTime(run.at)}` : 'not run yet'} · ${cron}`),
			],
			...open.map(item => [
				element('span', '', item.line),
				...(item.urgent ? [element('span', 'warn', 'urgent')] : []),
			]),
		]),
	);

// One field and its button. `save` answers whether it saved
const oneField = ({ label, placeholder, action, save }) => {
	const form = element('form');
	const input = literal(element('input'));

	input.placeholder = placeholder;
	input.setAttribute('aria-label', label);
	form.append(input, element('button', '', action));
	form.addEventListener('submit', async event => {
		event.preventDefault();
		if (input.value.trim() && (await save(input.value.trim()))) input.value = '';
	});

	return form;
};

export default class WatchDetails extends Sheet {
	build() {
		this.found = element('div', 'found');
		this.settings = element('section', 'settings');
		this.elem.append(this.found, this.settings);
	}

	show(watch) {
		const found = watch.builtIn ? gitHubSections(watch) : checkSections(watch);
		const set = JSON.stringify([watch.ignore, watch.missing]);

		this.found.replaceChildren(...(found.length ? found : [element('span', 'quiet', 'Nothing found yet.')]));
		// Left as they are until a setting changes, so what's being typed in one isn't lost to a reading
		if (set === this.set) return;
		this.set = set;
		this.settings.replaceChildren(...(watch.name === PULL_REQUESTS ? this.ignored(watch) : this.values(watch)));
	}

	async saved(answer) {
		if (!answer.response?.ok) {
			new Notify({ intent: 'danger', content: `Not saved: ${refusal(answer)}.` });

			return false;
		}
		await this.options.changed();

		return true;
	}

	ignored({ ignore }) {
		const logins = element('div', 'logins');

		logins.append(
			...ignore.map(login =>
				button(`${login} ×`, () => this.changeIgnored(now => now.filter(each => each !== login)), {
					title: `Stop ignoring ${login}`,
				}),
			),
		);

		return [
			element('h3', '', 'Ignored logins: bots GitHub counts as people'),
			...(ignore.length ? [logins] : []),
			oneField({
				label: 'GitHub login to ignore',
				placeholder: 'GitHub login',
				action: 'Ignore',
				save: typed => this.changeIgnored(now => [...now, ...typed.split(/[\s,]+/).filter(Boolean)]),
			}),
		];
	}

	// The list is sent whole, so it's changed from what it is now, not from what was last shown here: another page or
	// `paude watch ignore` may have changed it since
	async changeIgnored(change) {
		const { remote } = this.options;
		const read = await getWatches(remote);

		if (!read.response?.ok) return this.saved(read);

		const { ignore } = read.body.find(({ name }) => name === PULL_REQUESTS);

		return this.saved(await setWatch(PULL_REQUESTS, { ignore: change(ignore) }, remote));
	}

	values({ name, missing = [] }) {
		return missing.map(key =>
			oneField({
				label: key,
				placeholder: key,
				action: 'Set',
				save: async value => this.saved(await setWatch(name, { set: { key, value } }, this.options.remote)),
			}),
		);
	}
}
