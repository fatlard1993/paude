import { Elem, styled } from '@vanilla-bean/components';

import { Bar, CRAMPED } from '../Bar';

// Below this the side panels cover the whole terminal
export const NARROW = '(max-width: 800px)';

// How far a phone's home bar reaches over the page's foot, as the key bar keeps clear of it: none once the keyboard
// covers it
const overHomeBar = ({ safeArea }) => `calc(${safeArea.bottom} - (100dvh - var(--visible-height, 100dvh)))`;

export const Body = styled.Component`
	flex: 1;
	min-height: 0;
	display: flex;
	position: relative;
	/* Clear of a phone's notch on its side; the panels, placed from the padding's outer edge, add it themselves */
	padding-inline: ${({ safeArea }) => `${safeArea.left} ${safeArea.right}`};

	.terminal-column {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		position: relative;
	}

	/* What Claude asks, as buttons over the bottom of the terminal: on a phone, where its dialog is hard to work */
	.asking-overlay {
		position: absolute;
		left: 8px;
		right: 8px;
		bottom: calc(8px + var(--key-bar-height, 0px));
		z-index: 2;
		max-height: 70%;
		overflow: auto;
		display: none;
	}

	@media ${({ media }) => `${media.touch}, ${media.phone}`} {
		.asking-overlay.shown {
			display: flex;
		}
	}

	/* paude's own question (a session asking to start another) has no dialog on Claude's screen to answer instead */
	.asking-overlay.shown.own {
		display: flex;
	}

	/* A usage limit stopped the turn: shown on any screen, since Claude's own says nothing of carrying on; at the top,
	   clear of the prompt box */
	.limit-overlay {
		position: absolute;
		left: 8px;
		right: 8px;
		top: 8px;
		z-index: 2;
		max-width: 480px;
		margin-left: auto;
		display: none;

		&.shown {
			display: flex;
		}
	}

	/* The catch-up tour keeps left, clear of the side panel it opens */
	.limit-overlay.tour {
		margin-left: 0;
		margin-right: auto;
	}

	/* Over the terminal, holding only the buttons beside Claude's done lines */
	.fork-layer {
		position: absolute;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		pointer-events: none;
	}

	/* A button, not a link in the text: plain to see, and only pressed on purpose */
	.fork-here {
		position: absolute;
		display: flex;
		align-items: center;
		gap: ${({ space }) => space.sm};
		box-sizing: border-box;
		padding: 0 ${({ space }) => space.sm};
		border: 1px solid ${({ colors }) => colors.alpha(colors.light(colors.blue), 0.6)};
		border-radius: ${({ radius }) => radius.sm};
		background: ${({ colors }) => colors.alpha(colors.blue, 0.25)};
		color: ${({ colors }) => colors.lightest(colors.blue)};
		font-family: inherit;
		white-space: nowrap;
		cursor: pointer;
		pointer-events: auto;
	}

	.fork-here.compact .words {
		display: none;
	}

	.fork-here:hover {
		background: ${({ colors }) => colors.alpha(colors.blue, 0.45)};
	}

	/* Over the terminal, holding the bands that fold paude's own prompts away */
	.paude-prompts {
		position: absolute;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		pointer-events: none;
	}

	/* A band over a prompt paude sent: what it was, and a nudge's suggestion, set apart from Claude's text by its edge */
	.paude-prompt {
		position: absolute;
		display: flex;
		align-items: flex-start;
		gap: ${({ space }) => space.sm};
		box-sizing: border-box;
		overflow: hidden;
		padding: 0 ${({ space }) => space.sm};
		border-left: 3px solid ${({ colors }) => colors.alpha(colors.light(colors.teal), 0.7)};
		/* Hatched: the rows it holds are folded away, not empty */
		background-image: repeating-linear-gradient(
			-45deg,
			${({ colors }) => colors.alpha(colors.white, 0.03)} 0 6px,
			transparent 6px 12px
		);
		font-family: inherit;
		line-height: 1.4;
		cursor: pointer;
		pointer-events: auto;
	}

	.paude-prompt.ping {
		align-items: center;
		border-left-color: ${({ colors }) => colors.alpha(colors.light(colors.warning), 0.6)};
	}

	.paude-prompt .chip {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.4em;
		padding: 0 0.5em;
		border-radius: ${({ radius }) => radius.sm};
		background: ${({ colors }) => colors.alpha(colors.teal, 0.25)};
		color: ${({ colors }) => colors.lightest(colors.teal)};
		white-space: nowrap;
	}

	.paude-prompt.ping .chip {
		background: ${({ colors }) => colors.alpha(colors.warning, 0.2)};
		color: ${({ colors }) => colors.lightest(colors.warning)};
	}

	.paude-prompt .news {
		display: -webkit-box;
		overflow: hidden;
		color: ${({ colors }) => colors.muted};
		font-style: italic;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
	}

	.paude-prompt .news.decided {
		color: ${({ colors }) => colors.light(colors.teal)};
	}

	/* Unfolded: the text is Claude's to show again, and only the chip at the row's end folds it */
	.paude-prompt.unfolded {
		justify-content: flex-end;
		border-left: none;
		background: none;
		pointer-events: none;
	}

	.paude-prompt.unfolded .chip {
		pointer-events: auto;
	}

	/* Floats over the terminal rather than taking a column, so opening it never changes the session's size */
	.notes,
	.git,
	.shares,
	.activity,
	.tasks,
	.links,
	.files,
	.shell {
		position: absolute;
		top: 8px;
		bottom: max(8px, ${overHomeBar});
		/* As tall as top and bottom leave it, over the 100% a panel's own style gives it */
		height: auto;
		z-index: 2;
		box-sizing: border-box;
		border-radius: ${({ radius }) => radius.lg};
		border: 1px solid ${({ colors }) => colors.border};
		background: ${({ colors }) => colors.alpha(colors.black, 0.04)};
		backdrop-filter: blur(18px) saturate(160%);
		-webkit-backdrop-filter: blur(18px) saturate(160%);
		box-shadow: 0 8px 32px ${({ colors }) => colors.alpha(colors.vantablack, 0.45)};
		overflow: hidden;
		opacity: 0;
		pointer-events: none;
		transition:
			opacity 0.15s ease,
			transform 0.15s ease;
	}

	.notes.open,
	.git.open,
	.shares.open,
	.activity.open,
	.tasks.open,
	.links.open,
	.files.open,
	.shell.open {
		opacity: 1;
		transform: none;
		pointer-events: auto;
	}

	.notes,
	.git,
	.shares,
	.activity,
	.tasks,
	.links {
		right: calc(8px + ${({ safeArea }) => safeArea.right});
		width: min(var(--notes-width, 360px), calc(100% - 16px));
		transform: translateX(12px);
	}

	/* A page wants room: half the view until the side panels are dragged to a width of their own */
	.links.output {
		width: min(var(--notes-width, 50%), calc(100% - 16px));
	}

	.output .output-body {
		padding: 0;
		overflow: hidden;
	}

	.output .output-body > * {
		flex: 1;
	}

	.files {
		left: calc(8px + ${({ safeArea }) => safeArea.left});
		width: min(var(--files-width, 62%), calc(100% - 16px));
		transform: translateX(-12px);
	}

	.shell {
		top: auto;
		left: calc(8px + ${({ safeArea }) => safeArea.left});
		right: calc(8px + ${({ safeArea }) => safeArea.right});
		height: min(var(--shell-height, 100%), calc(100% - 16px));
		transform: translateY(12px);
	}

	.files.fullscreen {
		inset: 8px calc(8px + ${({ safeArea }) => safeArea.right}) max(8px, ${overHomeBar})
			calc(8px + ${({ safeArea }) => safeArea.left});
		width: auto;
	}

	.resize {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 6px;
		cursor: ew-resize;
		z-index: 3;
	}

	.notes .resize,
	.git .resize,
	.shares .resize,
	.activity .resize,
	.tasks .resize,
	.links .resize {
		left: 0;
	}

	.files .resize {
		right: 0;
	}

	.shell .resize {
		top: 0;
		bottom: auto;
		left: 0;
		right: 0;
		width: auto;
		height: 6px;
		cursor: ns-resize;
	}

	.files.fullscreen .resize {
		display: none;
	}

	.resize:hover,
	.resizing .resize {
		background: ${({ colors }) => colors.alpha(colors.white, 0.15)};
	}

	.resizing {
		transition: none;
	}

	@media ${NARROW} {
		.notes,
		.git,
		.shares,
		.activity,
		.tasks,
		.links {
			inset: 0;
			width: auto;
			border-radius: 0;
			border: none;
		}

		.resize {
			display: none;
		}

		.files,
		.shell {
			inset: 0;
			width: auto;
			height: auto;
			border-radius: 0;
			border: none;
		}

		/* Full screen, clear of a phone's home bar */
		.notes,
		.git,
		.shares,
		.activity,
		.tasks,
		.links,
		.files,
		.shell {
			padding-bottom: max(0px, ${overHomeBar});
		}

		/* Full screen over Claude's own key bar, which would show through the glass */
		.shell {
			background: ${({ colors }) => colors.alpha(colors.black, 0.96)};
		}
	}
`;

export const TopBar = styled(
	Bar,
	({ colors, space }) => `
		/* The session's own color, in kitty-bg's tints */
		.tinted & {
			border-bottom: 2px solid var(--session-accent);
		}

		.title {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			flex: 1;
			min-width: 0;
			overflow: hidden;
			font-weight: bold;
			white-space: nowrap;
		}

		.name {
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.state {
			width: 8px;
			height: 8px;
			flex-shrink: 0;
			border-radius: 50%;
			background: ${colors.alpha(colors.white, 0.25)};
		}

		.state.busy {
			background: ${colors.light(colors.orange)};
			animation: paude-pulse 1.2s ease-in-out infinite;
		}

		.state.waiting {
			background: ${colors.light(colors.warning)};
			box-shadow: 0 0 0 3px ${colors.alpha(colors.light(colors.warning), 0.3)};
			animation: none;
		}

		.state.offline {
			background: ${colors.danger};
		}

		@keyframes paude-pulse {
			50% {
				opacity: 0.35;
			}
		}

		/* On a phone the tool buttons fold into one menu */
		.ghost.tools {
			display: none;
		}

		@media ${NARROW} {
			.ghost.tool {
				display: none;
			}

			.ghost.tools {
				display: inline-flex;
				align-items: center;
				justify-content: center;
			}
		}

		/* A task is running */
		.ghost.busy i {
			color: ${colors.light(colors.yellow)};
			animation: paude-busy 1.2s ease-in-out infinite;
		}

		@keyframes paude-busy {
			50% {
				opacity: 0.4;
			}
		}


		/* The meter's count beside its gauge; a cache gone cold reads amber */
		.meter .meter-text {
			font-size: 0.8em;
			white-space: nowrap;
		}

		.meter.cold {
			color: ${colors.light(colors.warning)};
		}

		/* A short-lived session says so, a press from being kept */
		.tool.lifetime.brief {
			color: ${colors.light(colors.warning)};
		}

		/* A session that keeps going says so: it acts on its own while you're away; fabled, a Fable monitor drives it */
		.tool.lifetime.going {
			color: ${colors.light(colors.green)};
		}

		.tool.lifetime.fabled {
			color: ${colors.lighter(colors.purple)};
		}

		/* The lever names what it switches, and what it was before the last switch while that can be put back */
		.lifetime .lifetime-text {
			font-size: 0.8em;
			white-space: nowrap;
		}

		.lifetime .lifetime-was {
			margin-left: ${space.xs};
			font-size: 0.7em;
			opacity: 0.5;
			white-space: nowrap;
		}

		.divider {
			width: 1px;
			height: 20px;
			margin: 0 ${space.xs};
			background: ${colors.alpha(colors.white, 0.1)};
		}

		/* Cramped, the bar keeps the session's name: the divider gives way */
		@media ${CRAMPED} {
			.divider {
				display: none;
			}
		}
	`,
);

export const SelectHint = styled(
	Elem,
	({ colors, radius, space }) => `
		position: absolute;
		left: 50%;
		top: 12px;
		transform: translateX(-50%);
		z-index: 1;
		padding: ${space.sm} ${space.md};
		border-radius: ${radius.pill};
		background: ${colors.alpha(colors.black, 0.75)};
		color: ${colors.light(colors.orange)};
		pointer-events: none;
	`,
);

export const SelectionActions = styled.Component`
	position: absolute;
	z-index: 1;
	display: flex;
	gap: ${({ space }) => space.sm};
`;

export const Presence = styled(
	Elem,
	({ colors, radius, space }) => `
		display: flex;
		gap: ${space.sm};
		flex-shrink: 0;
		font-size: 0.8em;
		overflow: hidden;

		align-items: center;

		.who {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			padding: 2px ${space.sm};
			border-radius: ${radius.lg};
			background: ${colors.alpha(colors.white, 0.06)};
			color: ${colors.alpha(colors.white, 0.75)};
			white-space: nowrap;
		}

		.who i {
			font-size: 0.85em;
			opacity: 0.6;
		}

		.who.sizer {
			box-shadow: inset 0 0 0 1px ${colors.alpha(colors.orange, 0.6)};
		}

		.status {
			color: ${colors.light(colors.orange)};
		}

		/* The people stay a tap away in the panel */
		@media ${CRAMPED} {
			.who {
				display: none;
			}
		}
	`,
);

// Back's menu when sessions are waiting: back where you came from, or straight to one of them
