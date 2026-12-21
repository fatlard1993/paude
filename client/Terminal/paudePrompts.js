import { element, icon } from '../dom';
import { LOOK_BACK, paudeBlocks } from './paudeBlocks';

const LOOKS = {
	nudge: { icon: 'forward', label: 'Kept going by paude' },
	ping: { icon: 'mug-hot', label: 'Kept warm by paude' },
};

// paude's own prompts folded on Claude's screen: each covered by a band of its own that says what it was and, for a
// nudge, the suggestion it passed on, rather than the same paragraph again. Pressed, the band lifts off its text, and a
// chip at the end of its first row folds it again. Drawn in a layer after `screen` and redrawn with the rows, as the
// fork buttons are: xterm's own decorations hide on the alternate screen, which Claude draws on.
export const paudePrompts = ({ terminal, screen }) => {
	const layer = element('div', 'paude-prompts');
	// The prompts unfolded, by what they say: a ping's the same each time, so one unfolded unfolds them all
	const unfolded = new Set();
	let pending = false;
	let painted = '';

	const place = () => {
		const { rows, cols } = terminal;
		const buffer = terminal.buffer.active;
		const drawn = terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect();

		if (!drawn || !layer.parentElement) return;

		const column = layer.parentElement.getBoundingClientRect();
		const cellWidth = drawn.width / cols;
		const cellHeight = drawn.height / rows;
		const from = Math.max(0, buffer.viewportY - LOOK_BACK);
		const lines = [];

		for (let index = from; index < buffer.viewportY + rows; index++)
			lines.push(buffer.getLine(index)?.translateToString(true) ?? '');

		const bands = paudeBlocks(lines)
			.map(block => ({
				...block,
				top: from + block.start - buffer.viewportY,
				bottom: from + block.end - buffer.viewportY,
			}))
			.filter(({ bottom }) => bottom >= 0);

		const keyOf = block => `${block.kind}|${block.suggestion ?? ''}|${block.decided ?? ''}`;
		// Claude redraws its spinner many times a second: the bands are only built again when what they show has moved
		const now = JSON.stringify([
			drawn.left - column.left,
			drawn.top - column.top,
			cellWidth,
			cellHeight,
			bands.map(block => [block.top, block.bottom, keyOf(block), unfolded.has(keyOf(block))]),
		]);

		if (now === painted) return;
		painted = now;
		layer.replaceChildren(
			...bands.map(block => {
				const key = keyOf(block);
				const open = unfolded.has(key);
				const look = LOOKS[block.kind];
				const top = Math.max(0, block.top);
				const band = element('div', `paude-prompt ${block.kind}${open ? ' unfolded' : ''}`);
				const chip = element('span', 'chip');

				chip.append(icon(open ? 'compress' : look.icon), element('span', '', open ? 'Fold' : look.label));
				band.append(chip);
				if (!open && block.decided) band.append(element('span', 'news decided', `Decided: ${block.decided}`));
				if (!open && block.suggestion) band.append(element('span', 'news', block.suggestion));
				band.title = open ? "Fold paude's prompt away" : 'Show what paude sent';
				band.addEventListener('click', () => {
					if (open) unfolded.delete(key);
					else unfolded.add(key);
					place();
				});
				Object.assign(band.style, {
					left: `${drawn.left - column.left}px`,
					top: `${drawn.top - column.top + top * cellHeight}px`,
					width: `${cols * cellWidth}px`,
					height: `${(open ? 1 : Math.min(rows, block.bottom + 1) - top) * cellHeight}px`,
					fontSize: `${cellHeight * 0.7}px`,
					...(!open && { backgroundColor: terminal.options.theme?.background ?? '#000' }),
				});

				return band;
			}),
		);
	};
	const queue = () => {
		if (pending) return;
		pending = true;
		requestAnimationFrame(() => {
			pending = false;
			place();
		});
	};

	screen.after(layer);
	terminal.onRender(queue);
	terminal.onScroll(queue);

	return { layer, place };
};
