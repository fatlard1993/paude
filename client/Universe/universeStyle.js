import { Elem, styled } from '@vanilla-bean/components';

// How wide the panel beside a room looked at is, in screen pixels
export const FOCUS_WIDTH = 320;
// A phone's drawer's height, of the stage's, until it's dragged
export const DRAWER_OPENS = 0.55;
// A phone on its side: the drawer stands at the right, the whole height, as the panel does on a wide screen; under
// the ship it would leave a strip too low for the ship to read in
export const DRAWER_BESIDE = '(orientation: landscape)';

export const Stage = styled(
	Elem,
	({ colors, space, radius, media }) => `
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		background: #07090f;

		canvas {
			position: absolute;
			inset: 0;
			width: 100%;
			height: 100%;
			touch-action: none;
			image-rendering: pixelated;
		}

		canvas.dragging {
			cursor: grabbing;
		}

		canvas.pointing {
			cursor: pointer;
		}

		/* Over the cards: it's where the pointer is, and only there */
		.tip {
			position: absolute;
			top: 0;
			left: 0;
			z-index: 3;
			max-width: min(320px, calc(100% - 32px));
			padding: ${space.sm} ${space.md};
			/* Near enough opaque that a card under it doesn't read through */
			background: ${colors.alpha(colors.black, 0.97)};
			--aug-tl1: 6px;
			--aug-br1: 6px;
			--aug-border-all: 2px;
			--aug-border-bg: ${colors.light(colors.teal)};
			pointer-events: none;
			font-size: 0.85em;
		}

		.tip .rows {
			display: grid;
			grid-template-columns: auto 1fr;
			gap: 0 ${space.sm};
			margin: 2px 0;
		}

		.tip .key {
			color: ${colors.light(colors.teal)};
			text-transform: uppercase;
			font-size: 0.85em;
		}

		.tip .about {
			color: ${colors.muted};
		}

		/* A card's head: the grey's portrait beside its name and what it is */
		:is(.tip, .focus-card) .plate {
			display: flex;
			align-items: flex-end;
			gap: ${space.sm};
			margin-bottom: 2px;
		}

		/* A card's own drawings, not the stage's canvas, which fills it */
		.tip canvas,
		.focus-card canvas {
			position: static;
			inset: auto;
		}

		:is(.tip, .focus-card) .plate .portrait {
			flex: none;
			image-rendering: pixelated;
		}

		:is(.tip, .focus-card) .plate .words {
			display: flex;
			flex: 1;
			flex-direction: column;
			gap: 2px;
			min-width: 0;
		}

		:is(.tip, .focus-card) .plate .name {
			display: flex;
			align-items: center;
			gap: 6px;
		}

		:is(.tip, .focus-card) .plate .name strong {
			flex: 1;
			min-width: 0;
		}

		:is(.tip, .focus-card) .plate .subtitle {
			color: ${colors.muted};
			font-size: 0.85em;
		}

		:is(.tip, .focus-card) .light {
			flex: none;
			width: 8px;
			height: 8px;
			background: ${colors.alpha(colors.white, 0.2)};
		}

		:is(.tip, .focus-card) .light.working {
			background: ${colors.light(colors.teal)};
			box-shadow: 0 0 6px ${colors.teal};
		}

		:is(.tip, .focus-card) .light.needs {
			background: ${colors.light(colors.warning)};
			box-shadow: 0 0 6px ${colors.warning};
		}

		:is(.tip, .focus-card) .light.ready {
			background: ${colors.green};
		}

		:is(.tip, .focus-card) .light.limit {
			background: ${colors.danger};
			box-shadow: 0 0 6px ${colors.danger};
		}

		:is(.tip, .focus-card) .light.alarm {
			background: ${colors.danger};
			box-shadow: 0 0 6px ${colors.danger};
			animation: step-blink 0.5s steps(1) infinite;
		}

		/* Big numbers in lit windows, as a console's readouts */
		:is(.tip, .focus-card) .readouts {
			display: grid;
			grid-auto-columns: minmax(0, 1fr);
			grid-auto-flow: column;
			gap: 4px;
			margin: 2px 0 ${space.xs};
		}

		:is(.tip, .focus-card) .readout {
			display: flex;
			flex-direction: column;
			align-items: center;
			min-width: 0;
			padding: 4px 2px 3px;
			border: 1px solid ${colors.alpha(colors.white, 0.08)};
			background: ${colors.alpha(colors.black, 0.45)};
		}

		:is(.tip, .focus-card) .readout .value {
			color: ${colors.white};
			font-size: 1.7em;
			line-height: 1.1;
		}

		:is(.tip, .focus-card) .readout .key {
			overflow: hidden;
			max-width: 100%;
			color: ${colors.muted};
			font-size: 0.7em;
			text-overflow: ellipsis;
			text-transform: uppercase;
			white-space: nowrap;
		}

		:is(.tip, .focus-card) .readout.zero {
			opacity: 0.45;
		}

		:is(.tip, .focus-card) .readout.busy .value {
			color: ${colors.light(colors.teal)};
			text-shadow: 0 0 8px ${colors.alpha(colors.teal, 0.6)};
		}

		:is(.tip, .focus-card) .readout.warn {
			border-color: ${colors.alpha(colors.warning, 0.5)};
		}

		:is(.tip, .focus-card) .readout.warn .value {
			color: ${colors.light(colors.warning)};
			text-shadow: 0 0 8px ${colors.alpha(colors.warning, 0.6)};
		}

		:is(.tip, .focus-card) .instruments {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
			gap: 1px ${space.sm};
			margin: 2px 0 ${space.xs};
		}

		:is(.tip, .focus-card) .instrument {
			display: contents;
		}

		:is(.tip, .focus-card) .instrument .key {
			grid-column: 1;
		}

		:is(.tip, .focus-card) .instrument .gauge,
		:is(.tip, .focus-card) .instrument .pips,
		:is(.tip, .focus-card) .instrument .reading {
			grid-column: 2;
		}

		:is(.tip, .focus-card) .instrument .reading {
			margin-bottom: 3px;
			color: ${colors.muted};
			font-size: 0.85em;
		}

		:is(.tip, .focus-card) .gauge {
			position: relative;
			height: 8px;
		}

		/* Cut into segments, as the ship's own meters are */
		:is(.tip, .focus-card) .gauge .track {
			height: 100%;
			background: ${colors.alpha(colors.white, 0.1)};
			mask-image: repeating-linear-gradient(
				to right,
				#000 0 calc(100% / var(--segments) - 2px),
				transparent 0 calc(100% / var(--segments))
			);
		}

		:is(.tip, .focus-card) .gauge .lit {
			height: 100%;
			background: ${colors.light(colors.teal)};
		}

		:is(.tip, .focus-card) .gauge.warn .lit {
			background: ${colors.light(colors.warning)};
		}

		:is(.tip, .focus-card) .gauge.alarm .track {
			background: ${colors.alpha(colors.danger, 0.35)};
		}

		:is(.tip, .focus-card) .gauge.unknown .track {
			background: repeating-linear-gradient(
				-45deg,
				${colors.alpha(colors.white, 0.1)} 0 3px,
				transparent 0 6px
			);
		}

		:is(.tip, .focus-card) .gauge.cool .lit {
			background: ${colors.light(colors.blue)};
		}

		:is(.tip, .focus-card) .gauge .lit.draining {
			width: 100%;
			transform-origin: left;
			animation: drain var(--life) linear calc(-1 * var(--spent)) forwards;
		}

		@keyframes drain {
			from {
				transform: scaleX(1);
			}
			to {
				transform: scaleX(0);
			}
		}

		:is(.tip, .focus-card) .gauge .line {
			position: absolute;
			top: -2px;
			bottom: -2px;
			width: 2px;
			margin-left: -1px;
			background: ${colors.light(colors.danger)};
		}

		:is(.tip, .focus-card) .pips {
			display: flex;
			flex-wrap: wrap;
			gap: 2px;
		}

		:is(.tip, .focus-card) .pip {
			width: 8px;
			height: 8px;
			background: ${colors.alpha(colors.white, 0.12)};
		}

		:is(.tip, .focus-card) .pip.done {
			background: ${colors.light(colors.teal)};
		}

		:is(.tip, .focus-card) .pip.now {
			background: ${colors.light(colors.warning)};
		}

		/* What the card is linked to, each drawn over its name, to go to */
		:is(.tip, .focus-card) .linked {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: 8px;
			margin: 0 0 ${space.xs};
			padding: 4px 6px 3px;
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.08)};
			background: ${colors.alpha(colors.black, 0.3)};
		}

		:is(.tip, .focus-card) .linked .link {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 2px;
			max-width: 96px;
		}

		:is(.tip, .focus-card) .linked .link .label {
			max-width: 100%;
			overflow: hidden;
			font-size: 0.75em;
			white-space: nowrap;
			text-overflow: ellipsis;
			color: ${colors.alpha(colors.white, 0.7)};
		}

		:is(.tip, .focus-card) .linked .link.pressable {
			padding: 2px 3px 0;
			cursor: pointer;
		}

		:is(.tip, .focus-card) .linked .link.pressable:hover,
		:is(.tip, .focus-card) .linked .link.pressable:focus-visible {
			outline: 1px solid ${colors.warning};
			background: ${colors.alpha(colors.white, 0.06)};
		}

		:is(.tip, .focus-card) .linked .portrait {
			image-rendering: pixelated;
		}

		/* The crew: each session's grey as the ship draws it, its light at its feet */
		:is(.tip, .focus-card) .crew {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: 6px;
			margin: 0 0 ${space.xs};
			padding: 4px 6px 2px;
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.08)};
			background: ${colors.alpha(colors.black, 0.3)};
		}

		:is(.tip, .focus-card) .crew .member {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 2px;
		}

		:is(.tip, .focus-card) .crew .member.pressable {
			padding: 2px 2px 0;
			cursor: pointer;
		}

		:is(.tip, .focus-card) .crew .member.pressable:hover,
		:is(.tip, .focus-card) .crew .member.pressable:focus-visible {
			outline: 1px solid ${colors.light(colors.teal)};
			background: ${colors.alpha(colors.white, 0.06)};
		}

		:is(.tip, .focus-card) .crew .portrait {
			image-rendering: pixelated;
		}

		:is(.tip, .focus-card) .crew .light {
			width: 12px;
			height: 3px;
		}

		/* Each from its own deck: a stripe under it in its project's color */
		:is(.tip, .focus-card) .crew .member[style*='--project'] {
			border-bottom: 2px solid var(--project);
		}

		/* What was said lately: a line each, its writer's name in their color */
		:is(.tip, .focus-card) .chat {
			display: flex;
			flex-direction: column;
			gap: 3px;
			margin: 0 0 ${space.xs};
		}

		:is(.tip, .focus-card) .chat .said {
			padding: 2px 6px;
			border-left: 2px solid ${colors.alpha(colors.white, 0.15)};
			background: ${colors.alpha(colors.white, 0.04)};
			overflow-wrap: anywhere;
		}

		:is(.tip, .focus-card) .chat .said.claude {
			border-left-color: ${colors.light(colors.teal)};
			background: ${colors.alpha(colors.teal, 0.08)};
		}

		:is(.tip, .focus-card) .chat .who {
			margin-right: 6px;
			font-weight: bold;
		}

		:is(.tip, .focus-card) .chat .to {
			margin-right: 6px;
			padding: 0 4px;
			border: 1px solid ${colors.alpha(colors.light(colors.teal), 0.4)};
			color: ${colors.light(colors.teal)};
			font-size: 0.8em;
		}

		/* The other ships: each a row with its color, its name and what's lit there */
		:is(.tip, .focus-card) .fleet {
			display: flex;
			flex-direction: column;
			gap: 2px;
			margin: 0 0 ${space.xs};
		}

		:is(.tip, .focus-card) .fleet .ship {
			display: flex;
			align-items: center;
			gap: 6px;
			padding: 3px 6px;
			border: 1px solid transparent;
			background: ${colors.alpha(colors.white, 0.04)};
		}

		:is(.tip, .focus-card) .fleet .ship.pressable {
			cursor: pointer;
		}

		:is(.tip, .focus-card) .fleet .ship.pressable:hover,
		:is(.tip, .focus-card) .fleet .ship.pressable:focus-visible {
			border-color: ${colors.alpha(colors.light(colors.teal), 0.5)};
		}

		:is(.tip, .focus-card) .fleet .ship.chosen {
			border-color: ${colors.light(colors.teal)};
			background: ${colors.alpha(colors.teal, 0.12)};
		}

		:is(.tip, .focus-card) .fleet .swatch {
			flex: none;
			width: 10px;
			height: 10px;
		}

		:is(.tip, .focus-card) .fleet .name {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		:is(.tip, .focus-card) .fleet .counts {
			display: flex;
			gap: 3px;
		}

		:is(.tip, .focus-card) .fleet .count {
			min-width: 1.4em;
			padding: 0 4px;
			text-align: center;
			color: ${colors.black};
		}

		:is(.tip, .focus-card) .fleet .count.warn {
			background: ${colors.light(colors.warning)};
		}

		:is(.tip, .focus-card) .fleet .count.news {
			background: ${colors.light(colors.blue)};
		}

		:is(.tip, .focus-card) .fleet .count.busy {
			background: ${colors.light(colors.teal)};
		}

		:is(.tip, .focus-card) .fleet .quiet {
			color: ${colors.muted};
			font-size: 0.85em;
		}

		/* A pod's launch: a lamp for each step, named */
		:is(.tip, .focus-card) {
			--added: ${colors.light(colors.teal)};
			--removed: ${colors.light(colors.danger)};
		}

		:is(.tip, .focus-card) .instrument .steps {
			grid-column: 2;
		}

		:is(.tip, .focus-card) .steps {
			display: flex;
			gap: 3px;
		}

		:is(.tip, .focus-card) .step {
			flex: 1;
			padding: 1px 3px;
			border: 1px solid ${colors.alpha(colors.white, 0.15)};
			color: ${colors.muted};
			font-size: 0.75em;
			text-align: center;
			text-transform: uppercase;
			letter-spacing: 0.05em;
		}

		:is(.tip, .focus-card) .step.done {
			border-color: ${colors.alpha(colors.teal, 0.6)};
			background: ${colors.alpha(colors.teal, 0.25)};
			color: ${colors.light(colors.teal)};
		}

		:is(.tip, .focus-card) .step.todo {
			border-color: ${colors.light(colors.warning)};
			color: ${colors.light(colors.warning)};
		}

		:is(.tip, .focus-card) .step.now {
			border-color: ${colors.light(colors.warning)};
			color: ${colors.light(colors.warning)};
			animation: step-blink 1s steps(2) infinite;
		}

		:is(.tip, .focus-card) .step.fail {
			border-color: ${colors.light(colors.danger)};
			background: ${colors.alpha(colors.danger, 0.25)};
			color: ${colors.light(colors.danger)};
		}

		@keyframes step-blink {
			50% {
				opacity: 0.45;
			}
		}

		@media (prefers-reduced-motion: reduce) {
			:is(.tip, .focus-card) .step.now {
				animation: none;
			}
		}

		/* What a pod carries: a crate for each commit, a sheet for each file */
		:is(.tip, .focus-card) .manifest {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: 1px ${space.sm};
			align-items: center;
			margin: 2px 0 ${space.xs};
			font-size: 0.85em;
		}

		:is(.tip, .focus-card) .manifest .line {
			display: contents;
		}

		:is(.tip, .focus-card) .manifest .mark {
			width: 7px;
			height: 7px;
		}

		:is(.tip, .focus-card) .manifest .crate .mark {
			background: #a8702e;
			border-top: 2px solid #f2c66d;
		}

		:is(.tip, .focus-card) .manifest .sheet .mark {
			height: 8px;
			width: 6px;
			background: ${colors.alpha(colors.white, 0.8)};
		}

		:is(.tip, .focus-card) .manifest .text {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		:is(.tip, .focus-card) .manifest .detail {
			color: ${colors.muted};
		}

		:is(.tip, .focus-card) .manifest .alarm .text {
			color: ${colors.light(colors.danger)};
		}

		:is(.tip, .focus-card) .stack {
			display: flex;
			gap: 1px;
			height: 8px;
		}

		:is(.tip, .focus-card) .stack .segment {
			flex-basis: 0;
			min-width: 2px;
			background: ${colors.alpha(colors.white, 0.3)};
		}

		/* A terminal's glass: green on black, scanlines across it */
		:is(.tip, .focus-card) .crt {
			position: relative;
			display: flex;
			flex-direction: column;
			gap: 1px;
			margin: 0 0 ${space.xs};
			padding: 6px 8px;
			border: 1px solid ${colors.alpha(colors.green, 0.35)};
			background:
				repeating-linear-gradient(to bottom, ${colors.alpha(colors.black, 0)} 0 2px, ${colors.alpha(colors.black, 0.35)} 2px 3px),
				#06110b;
			color: #8fe3a8;
			font-family: monospace;
			font-size: 0.85em;
			line-height: 1.35;
			text-shadow: 0 0 4px ${colors.alpha(colors.green, 0.5)};
		}

		:is(.tip, .focus-card) .crt .when {
			align-self: flex-end;
			color: rgba(143, 227, 168, 0.5);
			font-size: 0.85em;
		}

		/* The latest prompt, a band across the screen's top */
		:is(.tip, .focus-card) .crt .prompt {
			display: -webkit-box;
			overflow: hidden;
			margin: -6px -8px 4px;
			padding: 4px 8px;
			border-bottom: 1px solid ${colors.alpha(colors.teal, 0.35)};
			background: ${colors.alpha(colors.teal, 0.14)};
			color: ${colors.lightest(colors.teal)};
			text-shadow: none;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 3;
		}

		:is(.tip, .focus-card) .crt .prompt::before {
			content: '> ';
		}

		:is(.tip, .focus-card) .crt .line {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		:is(.tip, .focus-card) .crt .line.earlier {
			color: rgba(143, 227, 168, 0.5);
		}

		:is(.tip, .focus-card) .crt .now {
			margin-top: 3px;
			color: ${colors.light(colors.warning)};
		}

		:is(.tip, .focus-card) .crt .cursor {
			display: inline-block;
			width: 0.55em;
			height: 1em;
			margin-left: 4px;
			vertical-align: -0.15em;
			background: currentColor;
		}

		@media (prefers-reduced-motion: no-preference) {
			:is(.tip, .focus-card) .crt .cursor {
				animation: blink 1s steps(1) infinite;
			}
		}

		:is(.tip, .focus-card) .pip.stale {
			background: ${colors.light(colors.warning)};
		}

		:is(.tip, .focus-card) .pip.fail {
			background: ${colors.light(colors.danger)};
		}

		:is(.tip, .focus-card) .spark,
		:is(.tip, .focus-card) .signal {
			display: flex;
			align-items: flex-end;
			gap: 2px;
			height: 18px;
		}

		:is(.tip, .focus-card) .spark .bar {
			flex: 1;
			background: ${colors.light(colors.teal)};
		}

		:is(.tip, .focus-card) .spark.warn .bar {
			background: ${colors.light(colors.warning)};
		}

		:is(.tip, .focus-card) .spark .bar.none {
			background: ${colors.alpha(colors.white, 0.12)};
		}

		:is(.tip, .focus-card) .signal .bar {
			width: 5px;
			background: ${colors.alpha(colors.white, 0.12)};
		}

		:is(.tip, .focus-card) .signal .bar.lit {
			background: ${colors.light(colors.teal)};
		}

		:is(.tip, .focus-card) .signal.weak .bar.lit {
			background: ${colors.light(colors.warning)};
		}

		@media (prefers-reduced-motion: no-preference) {
			:is(.tip, .focus-card) .light.working,
			:is(.tip, .focus-card) .pip.now {
				animation: glow 1.2s ease-in-out infinite alternate;
			}

			:is(.tip, .focus-card) .light.needs {
				animation: blink 0.8s steps(1) infinite;
			}
		}

		@keyframes glow {
			to {
				opacity: 0.45;
			}
		}

		@keyframes blink {
			50% {
				opacity: 0.2;
			}
		}

		.reply-card {
			position: absolute;
			z-index: 2;
			display: flex;
			flex-direction: column;
			gap: ${space.sm};
			width: min(380px, calc(100% - 32px));
			max-height: max(min(60%, 520px), min(100% - 16px, 300px));
			overflow: hidden;
			/* Clear of the cut corners */
			padding: calc(14px + ${space.xs}) calc(14px + ${space.sm});
			border: none;
			border-radius: 0;
			background: ${colors.surface};
			--aug-tl1: 14px;
			--aug-tr1: 14px;
			--aug-tr2: 14px;
			--aug-br1: 14px;
			--aug-bl1: 14px;
			--aug-bl2: 14px;
			--aug-border-all: 2px;
			--aug-border-bg: ${colors.light(colors.teal)};
		}

		.reply-card .head {
			display: flex;
			align-items: flex-start;
			gap: ${space.sm};
		}

		.reply-card .titles {
			flex: 1;
			min-width: 0;
		}

		.reply-card .titles strong {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.reply-card .about {
			color: ${colors.muted};
			font-size: 0.85em;
		}

		.reply-card .asked {
			padding-left: ${space.sm};
			border-left: 2px solid ${colors.teal};
			color: ${colors.muted};
			font-size: 0.85em;
			flex: none;
			max-height: 8lh;
			overflow: auto;
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}

		.reply-card .reply {
			flex: 1 1 auto;
			min-height: 0;
			overflow: auto;
			overflow-wrap: anywhere;
			font-size: 0.9em;
		}

		.reply-card .reply pre {
			overflow: auto;
		}

		/* What a new session is started with: its model and how long it lasts, side by side under where it goes */
		.reply-card .choices {
			display: flex;
			gap: ${space.sm};
		}

		.reply-card .choices select {
			flex: 1;
			min-width: 0;
		}

		.reply-card .answer {
			display: flex;
			flex-direction: column;
			gap: ${space.sm};
			min-height: 0;
		}

		.reply-card textarea {
			resize: vertical;
			font: inherit;
			min-height: 2.5em;
		}

		/* A folder to add: where it is, its path, whether to watch it, each on its own line */
		.pane .add-folder {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: ${space.sm};
		}

		.pane .add-folder .watch {
			display: flex;
			align-items: center;
			gap: ${space.sm};
		}

		.pane .add-folder button {
			align-self: flex-end;
		}

		/* A new arcade game: where, what it's called, who builds it, how they read, each on its own line, and what the
		   making prints */
		/* A mother-hub game opened from its cabinet: a bar of what can be done, then the game filling the rest */
		.pane.cabinet {
			display: flex;
			flex-direction: column;
			height: 100%;
			min-height: 60vh;
		}

		.pane.cabinet .cabinet-bar {
			display: flex;
			align-items: center;
			gap: 8px;
			flex-wrap: wrap;
			padding-bottom: 8px;
		}

		/* A cabinet's game on its hub: how it's doing, then what the hub can be told to do with it */
		.pane.cabinet-manage .verbs {
			display: flex;
			flex-wrap: wrap;
			gap: 8px;
			padding: 8px 0;
		}

		/* Where a cabinet's game can be reached, an address to a line with who it's for and a button to copy it */
		.pane.cabinet-share {
			display: flex;
			flex-direction: column;
			gap: 12px;
		}

		.pane.cabinet-share .address {
			display: flex;
			align-items: center;
			gap: 12px;
		}

		.pane.cabinet-share .words {
			flex: 1;
			min-width: 0;
		}

		.pane.cabinet-share a {
			display: block;
			overflow-wrap: anywhere;
		}

		.pane.cabinet .cabinet-game {
			flex: 1;
			width: 100%;
			min-height: 55vh;
			border: 0;
			border-radius: 8px;
			background: #000;
		}

		.pane .new-arcade {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: ${space.sm};
		}

		.pane .new-arcade .meta {
			color: ${colors.muted};
			font-size: 0.85em;
		}

		.pane .new-arcade button {
			align-self: flex-end;
		}

		.pane .new-arcade textarea {
			min-height: 4em;
			resize: vertical;
		}

		.pane .new-arcade .progress {
			max-height: 10em;
			overflow: auto;
			margin: 0;
			padding: ${space.sm} ${space.md};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.black, 0.35)};
			font-size: 0.85em;
			white-space: pre-wrap;
		}

		/* Where a new prompt goes, or a folder is added */
		.reply-card select.where,
		.pane select.where {
			font: inherit;
			padding: 2px ${space.xs};
			border: 1px solid ${colors.border};
			border-radius: ${radius.sm};
			background: ${colors.alpha(colors.black, 0.6)};
			color: inherit;
		}

		.reply-card .actions {
			display: flex;
			flex-wrap: wrap;
			justify-content: flex-end;
			gap: ${space.sm};
		}

		.docked-terminal {
			position: relative;
			display: flex;
			flex-direction: column;
			gap: ${space.xs};
		}

		/* What can be done with a selection, beside it */
		.docked-terminal .selected {
			position: absolute;
			z-index: 2;
			display: flex;
			gap: ${space.xs};
			padding: 2px;
			border: 1px solid ${colors.border};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.black, 0.85)};
		}

		/* As on the session's page: the buttons beside Claude's done lines, the hint while lines are picked, and what
		   Claude asks as buttons on a touch screen */
		.docked-terminal .fork-layer {
			position: absolute;
			inset: 0;
			z-index: 1;
			overflow: hidden;
			pointer-events: none;
		}

		.docked-terminal .fork-here {
			position: absolute;
			display: flex;
			align-items: center;
			gap: ${space.sm};
			box-sizing: border-box;
			padding: 0 ${space.sm};
			border: 1px solid ${colors.alpha(colors.light(colors.blue), 0.6)};
			border-radius: ${radius.sm};
			background: ${colors.alpha(colors.blue, 0.25)};
			color: ${colors.lightest(colors.blue)};
			font-family: inherit;
			white-space: nowrap;
			cursor: pointer;
			pointer-events: auto;
		}

		.docked-terminal .fork-here.compact .words {
			display: none;
		}

		.docked-terminal .fork-here:hover {
			background: ${colors.alpha(colors.blue, 0.45)};
		}

		.docked-terminal .select-hint {
			position: absolute;
			left: 50%;
			top: 28px;
			transform: translateX(-50%);
			z-index: 2;
			padding: ${space.sm} ${space.md};
			border-radius: ${radius.pill};
			background: ${colors.alpha(colors.black, 0.75)};
			color: ${colors.light(colors.orange)};
			pointer-events: none;
		}

		.docked-terminal .asking-overlay {
			position: absolute;
			left: 8px;
			right: 8px;
			bottom: calc(8px + var(--key-bar-height, 0px));
			z-index: 2;
			max-height: 70%;
			overflow: auto;
			display: none;
		}

		@media ${media.touch}, ${media.phone} {
			.docked-terminal .asking-overlay.shown {
				display: flex;
			}
		}

		.docked-terminal .asking-overlay.shown.own {
			display: flex;
		}

		/* How the connection stands, said only while it isn't live, as on the session's page: a pill over the terminal's
		   corner rather than a line of its own; a login to renew stays in a line, its command there to copy */
		.docked-terminal .about {
			position: absolute;
			top: ${space.xs};
			right: ${space.xs};
			z-index: 2;
			padding: 0 ${space.sm};
			border-radius: ${radius.pill};
			background: ${colors.alpha(colors.black, 0.75)};
			color: ${colors.muted};
			font-size: 0.8em;
			pointer-events: none;
		}

		.docked-terminal .about[data-state='connected'] {
			display: none;
		}

		.docked-terminal .about[data-state='unauthorized'] {
			position: static;
			padding: 0;
			background: none;
			font-size: 0.85em;
			pointer-events: auto;
		}

		/* The terminal see-through over a tint dark enough to read it by, the glass showing past its rows; sized to fit,
		   so no scrollbars */
		.docked-terminal .screen.dropping {
			outline: 2px dashed ${colors.light(colors.orange)};
			outline-offset: -2px;
		}

		/* Its own stacking context, so xterm's layers stay under what's laid over the terminal */
		/* Too wide for it even at the least font, it scrolls across, its scrollbar hidden */
		.docked-terminal .screen {
			flex: 1;
			min-height: 0;
			overflow: hidden;
			overflow-x: auto;
			scrollbar-width: none;
			padding: 2px;
			isolation: isolate;
		}

		.docked-terminal .xterm {
			background: ${colors.alpha(colors.black, 0.5)};
		}

		.docked-terminal .xterm-viewport {
			background-color: transparent !important;
			scrollbar-width: none;
		}

		.docked-terminal .xterm-viewport::-webkit-scrollbar {
			display: none;
		}

		/* xterm's own scrollbar, laid over its last columns while it scrolls */
		.docked-terminal .xterm-scrollable-element > .scrollbar {
			display: none;
		}

		/* As wide as the session's columns draw, as tall as its rows; pulled up by however much they overflow the screen
		   (the panel's fit sets it), so its oldest rows are cut off at the top and never its prompt at the bottom */
		.dock .docked-terminal .screen > .xterm {
			position: relative;
			display: block;
			width: max-content;
			height: max-content;
			overflow: visible;
		}

		.airlock-card .aboard {
			display: grid;
			gap: ${space.sm};
			min-height: 0;
			overflow-y: auto;
		}

		.airlock-card .aboard-session {
			display: grid;
			gap: 2px;
			padding: ${space.xs} ${space.sm};
			border-left: 2px solid ${colors.teal};
		}

		.airlock-card .aboard-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: ${space.sm};
		}

		.airlock-card .aboard-head .title {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.airlock-card .guest {
			color: ${colors.muted};
			font-size: 0.85em;
		}

		.reply-card .log {
			display: grid;
			gap: 2px;
			max-height: 50vh;
			overflow-y: auto;
		}

		.reply-card .log .use {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			column-gap: ${space.sm};
			padding: ${space.xs} ${space.sm};
			border: 0;
			border-left: 2px solid transparent;
			background: none;
			color: inherit;
			font: inherit;
			text-align: left;
			cursor: pointer;
		}

		.reply-card .log .use:hover:not(:disabled) {
			background: ${colors.alpha(colors.white, 0.06)};
		}

		.reply-card .log .use:disabled {
			cursor: default;
		}

		.reply-card .log .use.failed {
			border-left-color: ${colors.danger};
		}

		.reply-card .log .when {
			color: ${colors.muted};
			white-space: nowrap;
		}

		.reply-card .log .what {
			grid-column: 1 / -1;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			color: ${colors.muted};
		}

		.dock {
			position: absolute;
			z-index: 3;
			top: 12px;
			right: 16px;
			bottom: 12px;
			display: flex;
			flex-direction: column;
			gap: ${space.xs};
			width: min(620px, calc(100% - 32px));
			/* A width chosen on a wider window still leaves the grip on screen */
			max-width: calc(100% - 32px);
			padding: ${space.md} ${space.md} ${space.sm};
			box-sizing: border-box;
			/* Glass over the ship, as the session page's panels float over its terminal */
			border: 1px solid ${colors.border};
			border-radius: ${radius.lg};
			/* Light enough to see the stars and the ship through, blurred only a little */
			background: ${colors.alpha(colors.black, 0.18)};
			backdrop-filter: blur(3px) saturate(140%);
			-webkit-backdrop-filter: blur(3px) saturate(140%);
			box-shadow: 0 8px 32px ${colors.alpha(colors.vantablack, 0.45)};
			overflow: hidden;
		}

		.dock > .grip {
			position: absolute;
			top: 0;
			bottom: 0;
			left: 0;
			width: 7px;
			cursor: ew-resize;
			touch-action: none;
		}

		.dock > .grip:hover {
			background: ${colors.alpha(colors.light(colors.teal), 0.25)};
		}

		.dock > .head {
			display: flex;
			align-items: flex-start;
			gap: ${space.sm};
		}

		.dock > .head .titles {
			flex: 1;
			min-width: 0;
		}

		.dock > .head .titles strong {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.dock > .head .about {
			color: ${colors.muted};
			font-size: 0.85em;
		}

		:is(.dock, .reply-card) > .tabs {
			display: flex;
			flex-wrap: wrap;
			gap: 2px;
		}

		:is(.dock, .reply-card) > .tabs button {
			padding: 2px ${space.sm};
			font-size: 0.85em;
		}

		.dock > .tabs button.active {
			background: ${colors.alpha(colors.light(colors.teal), 0.2)};
			color: ${colors.light(colors.teal)};
		}

		.dock > .body {
			position: relative;
			flex: 1;
			min-height: 0;
		}

		.dock > .body > * {
			position: absolute;
			inset: 0;
		}

		.dock > .body > [hidden] {
			display: none;
		}

		.dock .update-panel {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: ${space.sm};
			overflow-y: auto;
		}

		.dock .update-panel p {
			margin: 0;
		}

		.dock .update-panel .error {
			color: ${colors.light(colors.red)};
		}

		.dock .update-panel .incoming {
			margin: 0;
			padding-left: ${space.md};
			font-size: 0.85em;
		}

		.dock .update-panel .incoming .more {
			color: ${colors.muted};
		}

		.dock .update-panel .log {
			align-self: stretch;
			margin: 0;
			padding: ${space.sm};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.black, 0.4)};
			font-size: 0.8em;
			white-space: pre-wrap;
		}

		.dock .update-panel.busy {
			opacity: 0.6;
			pointer-events: none;
		}

		.focus-card .title .fold {
			float: right;
			margin: -4px -6px 0 ${space.sm};
		}

		.tip img.icon,
		.focus-card .title img.icon,
		.focus-card .subtitle img.icon,
		.focus-card .item img.icon,
		.projects-list .project-row img.icon {
			width: 1em;
			height: 1em;
			margin-right: 0.35em;
			vertical-align: -0.15em;
			object-fit: contain;
		}

		.focus-card {
			position: absolute;
			z-index: 2;
			display: flex;
			flex-direction: column;
			gap: ${space.xs};
			width: ${FOCUS_WIDTH}px;
			max-height: calc(100% - 64px);
			overflow: hidden;
			padding: calc(12px + ${space.xs}) calc(10px + ${space.sm});
			box-sizing: border-box;
			background: #151920;
			--aug-tl1: 12px;
			--aug-tr1: 12px;
			--aug-tr2: 12px;
			--aug-br1: 12px;
			--aug-bl1: 12px;
			--aug-bl2: 12px;
			--aug-border-all: 2px;
			--aug-border-bg: ${colors.light(colors.teal)};
			font-size: 0.85em;
		}

		.focus-card .title {
			flex: none;
			overflow-wrap: anywhere;
		}

		.focus-card .scroll {
			display: flex;
			flex-direction: column;
			gap: ${space.xs};
			flex: 0 1 auto;
			min-height: 3em;
			margin-right: -${space.sm};
			padding-right: ${space.sm};
			overflow: hidden auto;
			overscroll-behavior: contain;
			scrollbar-width: thin;
			scrollbar-color: ${colors.alpha(colors.light(colors.teal), 0.4)} transparent;
		}

		.focus-card .rows {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: 0 ${space.sm};
			overflow-wrap: anywhere;
		}

		.focus-card .key {
			color: ${colors.light(colors.teal)};
			text-transform: uppercase;
			font-size: 0.85em;
		}

		.focus-card .items {
			display: flex;
			flex-direction: column;
			gap: 2px;
			margin-top: ${space.xs};
		}

		.focus-card .item {
			display: flex;
			flex-direction: column;
			min-width: 0;
			overflow-wrap: anywhere;
			padding: 2px ${space.sm};
			border: none;
			border-left: 2px solid ${colors.alpha(colors.white, 0.2)};
			background: none;
			color: inherit;
			font: inherit;
			text-align: left;
			cursor: pointer;
		}

		.focus-card .item:hover {
			background: ${colors.alpha(colors.white, 0.06)};
		}

		.focus-card .item.busy {
			border-left-color: ${colors.teal};
		}

		.focus-card .item.warn {
			border-left-color: ${colors.light(colors.warning)};
		}

		/* Another project's: its name in that project's color */
		.focus-card .item[style*='--project'] .label {
			color: var(--project);
		}

		.focus-card .item.off {
			opacity: 0.7;
		}

		.focus-card .item .detail {
			color: ${colors.muted};
			font-size: 0.9em;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.focus-card .verbs {
			display: flex;
			flex: none;
			flex-wrap: wrap;
			gap: 4px;
			margin-top: ${space.xs};
		}

		.focus-card .verbs button {
			display: flex;
			align-items: center;
			gap: 4px;
			padding: 2px ${space.sm};
			border: 1px solid ${colors.alpha(colors.light(colors.teal), 0.35)};
			border-radius: 0;
			background: none;
			color: inherit;
			font: inherit;
			cursor: pointer;
		}

		.focus-card .verbs button:hover {
			border-color: ${colors.light(colors.teal)};
		}

		.focus-card .verbs .break {
			flex-basis: 100%;
			height: 0;
		}

		/* A pod's Launch: the one big button, amber, blinking while its step is under way */
		.focus-card .verbs button.launch {
			flex: 1;
			justify-content: center;
			padding: ${space.xs} ${space.sm};
			border: 2px solid ${colors.light(colors.warning)};
			background: ${colors.alpha(colors.warning, 0.2)};
			color: ${colors.light(colors.warning)};
			font-weight: bold;
			text-transform: uppercase;
			letter-spacing: 0.08em;
		}

		.focus-card .verbs button.launch:hover {
			background: ${colors.alpha(colors.warning, 0.35)};
		}

		.focus-card .verbs button.launch.busy {
			cursor: progress;
			animation: step-blink 1s steps(2) infinite;
		}

		@media (prefers-reduced-motion: reduce) {
			.focus-card .verbs button.launch.busy {
				animation: none;
			}
		}

		.focus-card .verbs button.danger {
			margin-left: auto;
			border-color: ${colors.alpha(colors.light(colors.red), 0.45)};
			color: ${colors.light(colors.red)};
		}

		.focus-card .verbs button.danger:hover {
			border-color: ${colors.light(colors.red)};
		}

		.focus-card .verbs button.danger kbd {
			color: inherit;
		}

		.focus-card kbd {
			color: ${colors.light(colors.teal)};
			font: inherit;
			font-size: 0.85em;
			text-transform: uppercase;
		}

		/* No keys to press on a touch screen */
		@media ${media.touch} {
			.focus-card kbd {
				display: none;
			}
		}

		.projects-list {
			display: flex;
			flex-direction: column;
			gap: 2px;
		}

		.projects-list .project-row {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
			column-gap: ${space.sm};
			padding: ${space.xs} ${space.sm};
			border-left: 2px solid ${colors.alpha(colors.light(colors.teal), 0.4)};
		}

		.projects-list .project-row .about {
			grid-column: 1;
			color: ${colors.muted};
			font-size: 0.85em;
		}

		.projects-list .project-row .actions {
			grid-column: 2;
			grid-row: 1 / span 2;
			display: flex;
			gap: ${space.xs};
		}

		.dock > .body > .scrolling {
			overflow-y: auto;
		}
		/* Off a phone the drawer is no box of its own: what's in it stands on the stage, as it would without it */
		@media ${media.wide} {
			.drawer {
				display: contents;
			}

			.drawer > .grip {
				display: none;
			}
		}

		/* On a phone one drawer up from the bottom holds the card, the dock and the reply cards, whichever are up: the
		   dock's glass with a rounded top edge and a handle along it, each thing inside a plain block */
		@media ${media.phone} {
			/* The drawer dragged up over the bar, not cut off at the stage's top */
			& {
				overflow: visible;
			}

			.drawer {
				position: absolute;
				right: 0;
				bottom: 0;
				left: 0;
				z-index: 3;
				display: flex;
				flex-direction: column;
				gap: ${space.sm};
				height: var(--drawer, ${DRAWER_OPENS * 100}%);
				max-height: calc(100% + var(--over, 0px));
				padding: ${space.lg} ${space.md} calc(${space.sm} + env(safe-area-inset-bottom, 0px));
				box-sizing: border-box;
				border: 1px solid ${colors.border};
				border-bottom: none;
				border-radius: ${radius.lg} ${radius.lg} 0 0;
				background: ${colors.alpha(colors.black, 0.5)};
				backdrop-filter: blur(6px) saturate(140%);
				-webkit-backdrop-filter: blur(6px) saturate(140%);
				box-shadow: 0 -8px 32px ${colors.alpha(colors.vantablack, 0.45)};
				overflow: hidden;
			}

			/* Holding only the panel about what's looked at: no taller than that, so the ship has the rest */
			.drawer.fits {
				height: auto;
				max-height: min(var(--drawer, ${DRAWER_OPENS * 100}%), calc(100% + var(--over, 0px)));
			}

			.drawer > .grip {
				position: absolute;
				top: 0;
				right: 0;
				left: 0;
				height: 16px;
				cursor: ns-resize;
				touch-action: none;
			}

			.drawer > .grip::after {
				content: '';
				position: absolute;
				top: 5px;
				left: 50%;
				width: 40px;
				height: 4px;
				margin-left: -20px;
				border-radius: ${radius.pill};
				background: ${colors.alpha(colors.white, 0.35)};
			}

			.drawer .focus-card,
			.drawer .dock,
			.drawer .reply-card {
				position: static;
				width: auto;
				max-width: none;
				max-height: none;
				min-height: 0;
				padding: 0;
				border: none;
				border-radius: 0;
				background: none;
				box-shadow: none;
				backdrop-filter: none;
				-webkit-backdrop-filter: none;
			}

			.drawer .focus-card {
				flex: 0 1 auto;
				overflow: hidden;
			}

			/* Inside the card's edge: past it, focusing the button scrolls the card over */
			.drawer .focus-card .title .fold {
				margin-right: 0;
			}

			.drawer .focus-card .scroll {
				margin-right: 0;
				padding-right: 0;
			}

			/* The drawer's width, over any a wider screen gave it before the phone turned (kept for turning back) */
			.drawer .dock {
				flex: 1 1 auto;
				width: auto !important;
				overflow: hidden;
			}

			.drawer .dock > .grip {
				display: none;
			}

			/* The tabs in one row as their icons, shared out evenly; each named by its title */
			.drawer .dock > .tabs {
				flex-wrap: nowrap;
			}

			.drawer .dock > .tabs button {
				flex: 1 1 0;
				min-width: 0;
				padding: ${space.xs} 0;
			}

			.drawer .dock > .tabs button .label {
				display: none;
			}

			.drawer .dock > .tabs button i {
				margin-right: 0 !important;
			}

			.drawer .reply-card {
				flex: 1 1 auto;
				overflow-y: auto;
			}

			/* A header in one line: what it's about beside the title, as much as fits, the title first */
			.drawer .head .titles {
				display: flex;
				align-items: baseline;
				gap: ${space.sm};
			}

			.drawer .head .titles strong {
				flex: 0 1 auto;
				min-width: 0;
			}

			.drawer .head .titles .about {
				flex: 1 1 0;
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			/* A project's buttons under its name, not squeezing it to a word a line */
			.projects-list .project-row {
				grid-template-columns: minmax(0, 1fr);
				row-gap: ${space.xs};
			}

			.projects-list .project-row .actions {
				grid-column: 1;
				grid-row: auto;
				flex-wrap: wrap;
			}
		}

		@media ${media.phone} and ${DRAWER_BESIDE} {
			.drawer,
			.drawer.fits {
				top: 0;
				left: auto;
				width: min(50%, ${FOCUS_WIDTH}px);
				height: auto;
				max-height: none;
				padding-top: ${space.md};
				border-top: none;
				border-right: none;
				border-bottom: none;
				border-radius: ${radius.lg} 0 0 ${radius.lg};
				box-shadow: -8px 0 32px ${colors.alpha(colors.vantablack, 0.45)};
			}

			/* Only the panel: no taller than it, at the top */
			.drawer.fits {
				bottom: auto;
				max-height: 100%;
				border-bottom: 1px solid ${colors.border};
			}

			.drawer > .grip {
				display: none;
			}
		}

	`,
);
