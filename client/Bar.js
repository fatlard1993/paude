import { Toolbar, styled, theme } from '@vanilla-bean/components';

import { button } from './dom';

// Here the bar sheds what it can spare, its labels and who's here: below its own content breakpoint, narrower than a
// phone, since at a phone's widest the bar still has room for them; and on a phone on its side, wider but with a
// session's every tool in the bar rather than in a menu
export const CRAMPED = `(max-width: 600px), ${theme.media.sideways}`;

// Every page's top bar: where you are on the left, its tools on the right as quiet icons, over glass the page shows
// through. A page with a color of its own (a project's, a session's) underlines the bar with it.
export class Bar extends styled(
	Toolbar,
	({ colors, media, radius, safeArea, space }) => `
		&.variant-bar {
			padding-top: calc(${space.sm} + ${safeArea.top});
			padding-inline: calc(${space.md} + ${safeArea.left}) calc(${space.md} + ${safeArea.right});
			background: ${colors.alpha(colors.black, 0.55)};
			backdrop-filter: blur(12px);
			-webkit-backdrop-filter: blur(12px);
		}

		&.accented {
			border-bottom: 2px solid var(--bar-accent);
		}

		.ghost {
			flex-shrink: 0;
			min-width: 32px;
			height: 32px;
			padding: 0 ${space.sm};
		}

		/* A finger's size on a phone, upright, a session's tools waiting in its menu there; on its side or a tablet, the
		   bar holds them all at the size above. A crowded bar, its tools kept on it (a project's), keeps their width, or
		   they'd leave paude's bucket no room on a narrow phone */
		@media ${media.touch} and ${media.phone} and (orientation: portrait) {
			.ghost {
				height: 44px;
			}

			&:not(.crowded) .ghost {
				min-width: 44px;
			}
		}

		.ghost:where(:not(.active)) {
			color: ${colors.alpha(colors.white, 0.7)};
		}

		.ghost:where(:not(.active)):hover {
			color: ${colors.white};
		}

		.ghost.danger:hover {
			color: ${colors.light(colors.danger)};
		}

		/* A label the bar can spare, cramped: its icon and title stand for it */
		@media ${CRAMPED} {
			.ghost .spare {
				display: none;
			}
		}

		.ghost .count {
			position: absolute;
			top: 1px;
			right: 0;
			min-width: 14px;
			padding: 0 ${space.xs};
			border-radius: ${radius.pill};
			background: ${colors.orange};
			color: ${colors.white};
			font-size: 10px;
			line-height: 14px;
		}
	`,
) {
	static schema = {
		variant: { default: 'bar' },
		gap: { default: 4 },
		wrap: { default: false },
	};
}

export const ghostButton = (appendTo, { icon, label, title, onPress, className = '' }) => {
	const node = button(label, onPress, { icon, title: title ?? '', className: `ghost variant-flat ${className}` });

	appendTo.elem.append(node);

	return node;
};
