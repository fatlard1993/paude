import { relativeTime } from '@vanilla-bean/components/utils/date';

import { element } from '../dom';
import { ink, isHue } from '../../shared/hues';
import { drawSprite, spriteSize } from './art';
import { greyLook } from './scene';

// Where the head sits on the body, as the ship draws a standing grey
const NECK = 5;
// How many screen pixels to an art pixel
const PORTRAIT_SCALE = 3;
// How many segments a gauge is cut into
const SEGMENTS = 20;

const STATUS_WORDS = {
	working: 'at work',
	needs: 'needs you',
	ready: 'ready',
	limit: 'held by a usage limit',
	stopped: 'stopped',
	idle: 'nobody at it',
};

// A session's grey as the ship draws it: its skull as full as its context, waving while it needs you, eyes shut once
// stopped
export const portrait = (session, light, scale = PORTRAIT_SCALE) => {
	const canvas = element('canvas', 'portrait');
	const { head, worn, colors } = greyLook(session);
	const skull = `head-${head}${worn}${light === 'stopped' ? '-shut' : ''}`;
	const body = light === 'needs' ? 'bodyWave' : 'body';
	// As big as its skull is: the portrait grows with its context as the grey on the ship does
	const width = Math.max(spriteSize(skull).w, spriteSize(body).w);
	const height = Math.max(spriteSize(skull).h + NECK, spriteSize(body).h);

	canvas.width = width;
	canvas.height = height;
	canvas.style.width = `${width * scale}px`;
	canvas.style.height = `${height * scale}px`;

	const ctx = canvas.getContext('2d');

	drawSprite(ctx, body, width / 2, height, { colors });
	drawSprite(ctx, skull, width / 2, height - NECK, {
		colors: head === 'bursting' ? { ...colors, r: '#ff4a3a' } : colors,
	});

	return canvas;
};

// One of the rest aboard as the ship draws them: someone in a suit, a subagent's small grey, a Fable monitor
export const spritePortrait = ({ name, colors }, scale = PORTRAIT_SCALE) => {
	const canvas = element('canvas', 'portrait');
	const { w, h } = spriteSize(name);

	canvas.width = w;
	canvas.height = h;
	canvas.style.width = `${w * scale}px`;
	canvas.style.height = `${h * scale}px`;
	drawSprite(canvas.getContext('2d'), name, w / 2, h, { colors });

	return canvas;
};

// A picture drawn for a card, scaled as a portrait is: `paint(ctx)` draws it at its own size
const picturePortrait = ({ width, height, paint }, scale = PORTRAIT_SCALE) => {
	const canvas = element('canvas', 'portrait');

	canvas.width = width;
	canvas.height = height;
	canvas.style.width = `${width * scale}px`;
	canvas.style.height = `${height * scale}px`;
	paint(canvas.getContext('2d'));

	return canvas;
};

export const statusLight = state => {
	const light = element('span', `light ${state}`);

	light.title = STATUS_WORDS[state] ?? state;

	return light;
};

// A card's head: its portrait or icon, its title with its light, and what it is under that. `title` is the element
// the caller colors and may add a close button to
export const plate = ({ title, subtitle, light, portrait: session, sprite, picture, icon }) => {
	const head = element('div', 'plate');
	const words = element('div', 'words');
	const line = element('div', 'name');

	const under = subtitle ? element('div', 'subtitle', subtitle) : null;

	if (session) head.append(portrait(session, light));
	else if (sprite) head.append(spritePortrait(sprite));
	else if (picture) head.append(picturePortrait(picture));
	// A face is the card's own; the project it works in goes with the line that names it
	if (icon) (under && (session || sprite || picture) ? under : title).prepend(icon);
	if (light) line.append(statusLight(light));
	line.append(title);
	words.append(line);
	if (under) words.append(under);
	head.append(words);

	return head;
};

// A segmented bar, `fill` of it lit, with a mark at `line` when it has one; one with `drain` empties on its own over
// what's left of its life, so it needn't be painted again to move
const gauge = ({ fill, line, tone, drain }) => {
	const bar = element('div', `gauge${tone ? ` ${tone}` : ''}`);
	const track = element('div', 'track');
	const lit = element('div', 'lit');

	bar.style.setProperty('--segments', SEGMENTS);
	if (drain) {
		lit.classList.add('draining');
		lit.style.setProperty('--life', `${drain.life}ms`);
		lit.style.setProperty('--spent', `${drain.spent}ms`);
	} else lit.style.width = `${Math.round(Math.min(1, Math.max(0, fill)) * 100)}%`;
	track.append(lit);
	bar.append(track);
	if (line !== undefined) {
		const mark = element('div', 'line');

		mark.style.left = `${line * 100}%`;
		bar.append(mark);
	}

	return bar;
};

const pips = states => {
	const row = element('div', 'pips');

	for (const state of states) row.append(element('span', `pip${state ? ` ${state}` : ''}`));

	return row;
};

// A count for each stretch of time as a bar, each as tall as its share of the busiest, oldest first
const spark = (counts, tone) => {
	const row = element('div', `spark${tone ? ` ${tone}` : ''}`);
	const most = Math.max(1, ...counts);

	for (const count of counts) {
		const bar = element('span', count ? 'bar' : 'bar none');

		bar.style.height = `${Math.max(1, Math.round((count / most) * 100))}%`;
		row.append(bar);
	}

	return row;
};

// A connection's bars, each taller than the last, `lit` of them lit
const SIGNAL_BARS = 4;

const signal = lit => {
	const row = element('div', `signal${lit <= 1 ? ' weak' : ''}`);

	for (let bar = 0; bar < SIGNAL_BARS; bar++) {
		const each = element('span', bar < lit ? 'bar lit' : 'bar');

		each.style.height = `${((bar + 1) / SIGNAL_BARS) * 100}%`;
		row.append(each);
	}

	return row;
};

// A lamp for each step, named, lit by how it stands: done, to do, failing, under way, or waiting on one before it
const steps = list => {
	const row = element('div', 'steps');

	for (const { label, state } of list) row.append(element('span', `step ${state}`, label));

	return row;
};

// What a pod carries, a line each: a crate for each commit, a sheet for each file, with what each is
const manifest = lines => {
	const list = element('div', 'manifest');

	for (const { kind, text, detail, tone } of lines) {
		const line = element('div', `line ${kind}${tone ? ` ${tone}` : ''}`);

		line.append(element('span', 'mark'), element('span', 'text', text), element('span', 'detail', detail));
		list.append(line);
	}

	return list;
};

const dial = part =>
	(part.steps && steps(part.steps)) ||
	(part.pips && pips(part.pips)) ||
	(part.stack && stack(part.stack)) ||
	(part.spark && spark(part.spark, part.tone)) ||
	(part.signal !== undefined && signal(part.signal)) ||
	gauge(part);

// Each of a card's instruments: its name, its gauge, pips, sparkline or signal, and its reading in words under them
const instruments = parts => {
	const panel = element('div', 'instruments');

	for (const part of parts) {
		const each = element('div', 'instrument');

		each.append(element('span', 'key', part.key), dial(part));
		each.append(element('span', 'reading', part.words));
		if (part.about) each.title = part.about;
		panel.append(each);
	}

	return panel;
};

// Numbers that matter most, each big over its name
const readouts = parts => {
	const strip = element('div', 'readouts');

	for (const { key, value, tone, about } of parts) {
		const each = element('div', `readout${tone && value ? ` ${tone}` : ''}${value === 0 ? ' zero' : ''}`);

		each.append(element('span', 'value', String(value)), element('span', 'key', key));
		if (about) each.title = about;
		strip.append(each);
	}

	return strip;
};

// Pressed with the pointer, or from the keyboard as a button is
const pressable = (node, run) => {
	node.classList.add('pressable');
	node.tabIndex = 0;
	node.setAttribute('role', 'button');
	node.addEventListener('click', run);
	node.addEventListener('keydown', event => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		run();
	});
};

// The crew's portraits are drawn smaller than a card's own
const CREW_SCALE = 2;

// A grey for each session at it, its light at its feet, named by its title; one with `run` is pressed to go to it
const crew = members => {
	const row = element('div', 'crew');

	for (const { session, light, run, hue } of members) {
		const member = element('span', 'member');

		member.title = `${session.title || session.project || 'A new session'}${hue === undefined ? '' : ` in ${session.project}`}: ${STATUS_WORDS[light] ?? light}`;
		if (isHue(hue)) member.style.setProperty('--project', ink(hue, 60, 60));
		member.append(portrait(session, light, CREW_SCALE), statusLight(light));
		if (run) pressable(member, run);
		row.append(member);
	}

	return row;
};

// What a card is linked to, each drawn small over its name: a pod, a grey, a project's machine, an engine. One with
// `run` is pressed to go to it.
const LINK_SCALE = 2;
const POD_LINK_SCALE = 1.5;

const tint = (hue, light) => (isHue(hue) ? `hsl(${hue} 55% ${light}%)` : `hsl(215 10% ${light}%)`);

// A project's machine, small: a column on a plinth between two pylons, its core lit in its color
const machineGlyph = hue => ({
	width: 16,
	height: 20,
	paint: ctx => {
		const fill = (x, y, w, h, color) => {
			ctx.fillStyle = color;
			ctx.fillRect(x, y, w, h);
		};

		fill(7, 0, 2, 3, '#434d61');
		fill(1, 4, 2, 13, '#434d61');
		fill(13, 4, 2, 13, '#434d61');
		fill(4, 3, 8, 14, tint(hue, 22));
		for (let y = 5; y < 16; y += 3) fill(4, y, 8, 1, tint(hue, 32));
		fill(6, 6, 4, 6, tint(hue, 62));
		fill(0, 17, 16, 3, '#252c3b');
		fill(0, 17, 16, 1, '#434d61');
	},
});

// An engine's reactor, small: a casing round a core in its color, coils across it
const engineGlyph = hue => ({
	width: 16,
	height: 18,
	paint: ctx => {
		const fill = (x, y, w, h, color) => {
			ctx.fillStyle = color;
			ctx.fillRect(x, y, w, h);
		};

		fill(2, 1, 12, 15, '#434d61');
		fill(3, 2, 10, 13, '#0b0d12');
		fill(5, 4, 6, 9, tint(hue, 60));
		for (const y of [6, 9]) fill(3, y, 10, 1, '#252c3b');
		fill(0, 15, 16, 3, '#252c3b');
		fill(0, 15, 16, 1, '#434d61');
	},
});

const GLYPHS = { machine: machineGlyph, engine: engineGlyph };

const linked = items => {
	const row = element('div', 'linked');

	for (const { label, about, picture, portrait: session, light, glyph, hue, run } of items) {
		const item = element('span', 'link');
		const drawn =
			(picture && picturePortrait(picture, POD_LINK_SCALE)) ||
			(session && portrait(session, light, LINK_SCALE)) ||
			(GLYPHS[glyph] && picturePortrait(GLYPHS[glyph](hue), LINK_SCALE));

		if (drawn) item.append(drawn);
		item.append(element('span', 'label', label));
		item.title = about ?? label;
		if (run) pressable(item, run);
		row.append(item);
	}

	return row;
};

const colorOf = hue => (isHue(hue) ? ink(hue, 60, 68) : '');

// What was said lately, each line under its writer's name in their color, Claude's set apart, one to Claude marked
const chat = lines => {
	const log = element('div', 'chat');

	for (const { who, text, fromClaude, toClaude, hue } of lines) {
		const line = element('div', `said${fromClaude ? ' claude' : ''}`);
		const name = element('span', 'who', who);

		name.style.color = colorOf(hue);
		line.append(name);
		if (toClaude) line.append(element('span', 'to', 'to Claude'));
		line.append(element('span', 'text', text));
		log.append(line);
	}

	return log;
};

// The other ships, each in its color, with what needs you there, what's new and what's at work lit; in a card, each
// pressed to pick it
const fleet = ships => {
	const list = element('div', 'fleet');

	for (const { name, hue, needs, news, working, about, chosen, run } of ships) {
		const ship = element('div', `ship${chosen ? ' chosen' : ''}`);
		const swatch = element('span', 'swatch');
		const counts = element('span', 'counts');

		swatch.style.background = colorOf(hue) || 'currentColor';
		for (const [count, tone, word] of [
			[needs, 'warn', 'need you'],
			[news, 'news', 'new'],
			[working, 'busy', 'working'],
		])
			if (count) {
				const badge = element('span', `count ${tone}`, String(count));

				badge.title = `${count} ${word}`;
				counts.append(badge);
			}
		if (!counts.childElementCount) counts.append(element('span', 'quiet', 'quiet'));
		ship.title = about ?? '';
		ship.append(swatch, element('span', 'name', `${chosen ? '✓ ' : ''}${name}'s ship`), counts);
		if (run) pressable(ship, run);
		list.append(ship);
	}

	return list;
};

// A bar cut into a segment for each part, as wide as its share, in its color
const stack = parts => {
	const bar = element('div', 'stack');

	for (const { label, share, color } of parts) {
		const segment = element('span', 'segment');

		segment.style.flexGrow = String(share);
		if (color) segment.style.background = color;
		segment.title = label;
		bar.append(segment);
	}

	return bar;
};

// A session's terminal in a few lines: its latest prompt across its top, the end of its reply, a cursor on what it's
// doing now
const screen = ({ prompt, lines, earlier, at, now }) => {
	const glass = element('div', 'crt');

	if (prompt) glass.append(element('div', 'prompt', prompt));
	if (at) glass.append(element('div', 'when', `replied ${relativeTime(at)}`));
	if (earlier && lines.length) glass.append(element('div', 'line earlier', '…'));
	for (const line of lines) glass.append(element('div', 'line', line));
	if (now) {
		const doing = element('div', 'now', now);

		doing.append(element('span', 'cursor'));
		glass.append(doing);
	}

	return glass;
};

// What goes between a card's head and its rows, those parts it has: its readouts, its crew, its screen, its instruments
export const readings = ({
	readouts: numbers = [],
	crew: members = [],
	screen: shown,
	chat: lines = [],
	fleet: ships = [],
	instruments: parts = [],
	manifest: cargo = [],
	links = [],
}) => [
	...(links.length ? [linked(links)] : []),
	...(lines.length ? [chat(lines)] : []),
	...(ships.length ? [fleet(ships)] : []),
	...(numbers.length ? [readouts(numbers)] : []),
	...(members.length ? [crew(members)] : []),
	...(shown ? [screen(shown)] : []),
	...(parts.some(Boolean) ? [instruments(parts.filter(Boolean))] : []),
	...(cargo.length ? [manifest(cargo)] : []),
];

// What of a card's parts goes into the key it's painted again by: what it shows, not how far a drain has run
export const paintedParts = ({
	subtitle,
	light,
	portrait: session,
	sprite,
	readouts: numbers,
	crew: members = [],
	screen: shown,
	chat: lines,
	fleet: ships = [],
	instruments: parts = [],
	manifest: cargo = [],
	picture,
	projectIcon,
	links = [],
}) => [
	picture?.key,
	links.map(({ key, label, picture: drawn, portrait: member, light: state, hue }) => [
		key,
		label,
		drawn?.key,
		member && [greyLook(member), state],
		hue,
	]),
	cargo,
	subtitle,
	projectIcon,
	sprite,
	lines,
	ships.map(({ key, needs, news, working, chosen }) => [key, needs, news, working, chosen]),
	numbers,
	members.map(({ session: member, light: state, hue }) => [member.key, state, greyLook(member).head, hue]),
	shown,
	light,
	session && [greyLook(session), session.status],
	parts
		.filter(Boolean)
		.map(({ key, fill, words, pips: states, spark: counts, signal: lit, stack: segments, drain, steps: lamps }) => [
			key,
			lamps,
			segments,
			drain ? 'drain' : fill,
			words,
			states,
			counts,
			lit,
		]),
];
