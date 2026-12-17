import { Component, styled } from '@vanilla-bean/components';

import { element, icon } from '../dom';

// The keys a phone keyboard lacks but Claude Code leans on. Arrows and Enter are icons: a phone draws ⏎ and ↑ from
// whatever font has them, at its own size and height.
const KEYS = [
	{ label: 'Esc', sequence: '\x1b' },
	{ label: 'Tab', sequence: '\t' },
	{ label: 'Shift Tab', sequence: '\x1b[Z' },
	{ label: '^C', sequence: '\x03', title: 'Ctrl+C' },
	{ icon: 'arrow-up', sequence: '\x1b[A', title: 'Up' },
	{ icon: 'arrow-down', sequence: '\x1b[B', title: 'Down' },
	{ icon: 'arrow-left', sequence: '\x1b[D', title: 'Left' },
	{ icon: 'arrow-right', sequence: '\x1b[C', title: 'Right' },
	{ label: '/', sequence: '/' },
	{ icon: 'arrow-turn-down fa-rotate-90', sequence: '\r', title: 'Enter' },
];

const Bar = styled(
	Component,
	({ colors, media, safeArea, space }) => `
		display: none;
		gap: ${space.xs};
		padding: ${space.xs} ${space.sm};
		/* Clear of the home indicator, but not of the keyboard, which covers it: the room shrinks as the keyboard opens */
		padding-bottom: max(${space.xs}, calc(${safeArea.bottom} - (100dvh - var(--visible-height, 100dvh))));
		overflow-x: auto;

		@media ${media.touch} {
			display: flex;
		}

		/* Keys, raised as the library's are, in gray so the bevel shows on the dark */
		button {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			flex: 1 0 auto;
			min-width: 40px;
			min-height: 36px;
			background-color: ${colors.dark(colors.gray)};
			color: inherit;
			font: inherit;
		}
	`,
);

// Fires on click, which a swipe along the bar cancels, so scrolling to a key doesn't press the ones it passes.
// Canceling pointerdown keeps focus, and the phone keyboard, on the terminal.
const keyButton = ({ label, icon: name, title }, press) => {
	const button = element('button', 'variant-raised');

	if (name) button.append(icon(name));
	else button.textContent = label;
	if (title) button.setAttribute('aria-label', title);
	button.title = title ?? '';
	button.addEventListener('pointerdown', event => event.preventDefault());
	button.addEventListener('click', press);

	return button;
};

// What floats over the bottom of the screen (toasts, the asking card) stands above the tallest key bar showing, as
// --key-bar-height; one that leaves the page measures nothing and is let go
const heights = new Map();
const standClear = new ResizeObserver(entries => {
	for (const { target, borderBoxSize } of entries) {
		heights.set(target, borderBoxSize[0]?.blockSize ?? 0);
		if (!target.isConnected) standClear.unobserve(target);
	}
	for (const [bar, height] of heights) if (!height) heights.delete(bar);

	const tallest = Math.max(0, ...heights.values());

	for (const property of ['--vbc-notify-offset', '--key-bar-height'])
		if (tallest) document.documentElement.style.setProperty(property, `${tallest}px`);
		else document.documentElement.style.removeProperty(property);
});

export default class KeyBar extends Bar {
	build() {
		standClear.observe(this.elem);

		const select = keyButton({ label: 'Select' }, () => this.options.selectLines());

		select.title = this.options.selectTitle ?? 'Comment on lines: tap the first, then the last';
		this.elem.append(select);

		// Someone who may comment but not type gets Select alone
		if (!this.options.sendKey) return;

		for (const key of KEYS) this.elem.append(keyButton(key, () => this.options.sendKey(key.sequence)));
		if (this.options.attach)
			this.elem.append(keyButton({ icon: 'paperclip', title: 'Attach a photo or file' }, this.options.attach));
	}
}
