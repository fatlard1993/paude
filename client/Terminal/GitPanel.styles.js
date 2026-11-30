import { Component, styled } from '@vanilla-bean/components';

// What text sits on over the panel's glass
const layer = colors => colors.alpha(colors.vantablack, 0.5);

const Panel = styled(
	Component,
	({ colors, radius, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.sm};
		height: 100%;
		min-height: 0;
		padding: ${space.sm};
		box-sizing: border-box;

		/* Focused so Esc closes it; nothing to show for that */
		&:focus {
			outline: none;
		}

		&.busy {
			cursor: progress;
		}

		&.busy button {
			pointer-events: none;
			opacity: 0.6;
		}

		.bar, .tabs, .body, .output {
			border-radius: ${radius.md};
			background: ${layer(colors)};
		}

		.bar {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			padding: ${space.sm};
		}

		.spacer {
			flex: 1;
		}

		button {
			padding: ${space.xs} ${space.md};
			border-radius: ${radius.sm};
			background: ${colors.alpha(colors.white, 0.1)};
			color: inherit;
			font: inherit;
		}

		button.icon-only {
			padding: ${space.xs} ${space.sm};
		}

		button.primary {
			background: ${colors.alpha(colors.blue, 0.45)};
		}

		button.danger:hover {
			background: ${colors.alpha(colors.danger, 0.45)};
		}

		button:disabled {
			opacity: 0.4;
			cursor: default;
		}

		.branch {
			font-weight: bold;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		/* Which repository: the session's folder's, or a choice of each the session worked in */
		.repository {
			color: ${colors.muted};
			white-space: nowrap;
		}

		select.repository {
			min-width: 0;
			max-width: 12em;
			text-overflow: ellipsis;
			background: transparent;
			border: none;
			font: inherit;
			cursor: pointer;
		}

		.tracking, .meta {
			color: ${colors.muted};
			font-size: 0.85em;
			font-variant-numeric: tabular-nums;
		}

		/* What git said, kept until dismissed when it refused */
		.output {
			display: none;
			align-items: flex-start;
			gap: ${space.sm};
			padding: ${space.sm};
		}

		.output.shown {
			display: flex;
		}

		.output.error {
			box-shadow: inset 3px 0 ${colors.light(colors.danger)};
		}

		.output pre {
			flex: 1;
			margin: 0;
			max-height: 10em;
			overflow: auto;
			white-space: pre-wrap;
			font-size: 0.85em;
		}

		.tabs {
			display: flex;
			gap: ${space.xs};
			padding: ${space.xs};
			border-bottom: none;
			overflow: visible;
		}

		.tabs button {
			flex: 1 1 auto;
			min-width: 0;
			overflow: hidden;
			margin-bottom: 0;
			padding: ${space.xs} ${space.sm};
			border-bottom: none;
			border-radius: ${radius.sm};
			color: inherit;
			font-size: 0.9em;
			background: transparent;
			opacity: 0.7;
		}

		/* The git tabs mark the open one for the reader; the links and artifacts filters, by class */
		.tabs button[aria-selected='true'], .tabs button.active {
			background: ${colors.alpha(colors.white, 0.08)};
			color: inherit;
			font-weight: normal;
			opacity: 1;
		}

		/* A group's switch sits in the bar where the panel's title would be */
		.bar .section-switch {
			flex: 0 1 auto;
			padding: 0;
			background: none;
		}

		/* A count reads as part of the label: "Changes 3" */
		.tabs .count {
			margin-left: 0;
			color: inherit;
			font-size: inherit;
		}

		.tabs .count:not(:empty)::before {
			content: ' ';
		}

		.body {
			flex: 1;
			min-height: 0;
			overflow-y: auto;
			padding: ${space.sm};
			display: flex;
			flex-direction: column;
			gap: 2px;
		}

		.section-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			margin: ${space.sm} 2px ${space.xs};
			color: ${colors.muted};
			font-size: 0.8em;
			text-transform: uppercase;
			letter-spacing: 0.05em;
		}

		.section-head:first-child {
			margin-top: 2px;
		}

		.file, .branch-row {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			padding: 2px;
			border-radius: ${radius.sm};
		}

		.file:hover, .branch-row:hover {
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.file .path {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			text-align: left;
			background: transparent;
			padding: 2px ${space.xs};
		}

		.status {
			width: 1.2em;
			text-align: center;
			font-weight: bold;
		}

		.status.modified, .status.renamed, .status.copied { color: ${colors.light(colors.warning)}; }
		.status.added, .status.untracked { color: ${colors.light(colors.success)}; }
		.status.deleted { color: ${colors.light(colors.danger)}; }

		.branch-row .name {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.share a {
			color: inherit;
			text-decoration: none;
		}

		.share a:hover {
			text-decoration: underline;
		}

		/* What a named service runs, after its name */
		.share .detail {
			flex: 0 1 auto;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			color: ${colors.muted};
			font-size: 0.85em;
		}

		.share > i {
			width: 1.2em;
			text-align: center;
			opacity: 0.7;
		}

		.branch-row.current .name {
			font-weight: bold;
		}

		.branch-row.current .name::before {
			content: '● ';
			color: ${colors.light(colors.success)};
		}

		.commit-box {
			display: flex;
			flex-direction: column;
			gap: ${space.sm};
			margin-top: ${space.md};
		}

		.stack-body {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 3;
			overflow: hidden;
			white-space: pre-wrap;
		}

		.review-commit {
			padding: 2px ${space.sm};
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.check {
			cursor: pointer;
		}

		.commit-box input:not([type='checkbox']), .commit-box textarea, .commit-box select, .new-branch input {
			box-sizing: border-box;
			width: 100%;
			font: inherit;
		}

		.commit-options {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: flex-end;
			gap: ${space.sm};
		}

		.amend {
			flex: 1;
			display: flex;
			align-items: center;
			gap: ${space.sm};
			font-size: 0.85em;
			white-space: nowrap;
			cursor: pointer;
		}

		.amend input {
			margin: 0;
		}

		.new-branch {
			display: flex;
			gap: ${space.sm};
			margin-bottom: ${space.sm};
		}

		.history-item {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 2px;
			padding: ${space.sm};
			text-align: left;
			background: transparent;
			white-space: normal;
		}

		.history-item:hover {
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.refs {
			display: flex;
			flex-wrap: wrap;
			gap: ${space.xs};
		}

		.ref {
			padding: 0 ${space.sm};
			border-radius: ${radius.lg};
			font-size: 0.75em;
			background: ${colors.alpha(colors.blue, 0.3)};
		}

		.more {
			align-self: center;
			margin-top: ${space.sm};
		}

		/* The Links panel */
		.links-filters {
			flex-wrap: wrap;
		}

		.links-filters button {
			flex: 0 0 auto;
		}

		.link-search {
			box-sizing: border-box;
			width: 100%;
			font: inherit;
		}

		.decision-answer {
			display: flex;
			gap: 4px;
		}

		.decision-answer .link-search {
			flex: 1;
		}

		.link {
			display: flex;
			flex-direction: column;
			gap: 2px;
			padding: ${space.sm};
			border-radius: ${radius.sm};
		}

		.link:hover {
			background: ${colors.alpha(colors.white, 0.04)};
		}

		.link.pinned {
			box-shadow: inset 3px 0 ${colors.light(colors.warning)};
		}

		.link-head {
			display: flex;
			align-items: center;
			gap: ${space.sm};
		}

		.link-head i {
			width: 1.2em;
			text-align: center;
			opacity: 0.7;
		}

		.link-head a {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			color: ${colors.light(colors.blue)};
			text-decoration: none;
		}

		.link-head a:hover {
			text-decoration: underline;
		}

		.link-address {
			padding-left: calc(1.2em + ${space.sm});
			color: ${colors.gray};
			font-size: 0.75em;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.link > .meta {
			padding-left: calc(1.2em + ${space.sm});
		}

				.link-context .said-by {
			opacity: 0.7;
		}

		.link-context {
			padding-left: calc(1.2em + ${space.sm});
			color: ${colors.muted};
			font-size: 0.8em;
			overflow: hidden;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
		}

		/* The Artifacts panel: an image's preview under its name */
		.artifact-preview {
			display: block;
			padding-left: calc(1.2em + ${space.sm});
		}

		.artifact-preview img {
			display: block;
			cursor: zoom-in;
			max-width: 100%;
			max-height: 160px;
			border-radius: ${radius.sm};
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.link-head .download {
			color: inherit;
			opacity: 0.7;
			padding: 2px ${space.xs};
		}

		/* The Tasks panel */
		.task-name {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			text-align: left;
			background: transparent;
		}

		.ready-item {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			padding: ${space.xs} 0;
			font-size: 0.9em;
		}

		.ready-item .text {
			flex: 1;
			min-width: 0;
			overflow-wrap: anywhere;
		}

		.ready-item.done i { color: ${colors.light(colors.success)}; }
		.ready-item.todo i { color: ${colors.light(colors.warning)}; }

		.outcome.ok { color: ${colors.light(colors.success)}; }
		.outcome.failed { color: ${colors.light(colors.danger)}; }
		.outcome.running { color: ${colors.light(colors.warning)}; }

		button.on {
			background: ${colors.alpha(colors.blue, 0.45)};
		}

		/* A task's last run at a glance, before its name */
		.mark {
			display: inline-block;
			width: 1.2em;
			text-align: center;
			color: ${colors.muted};
		}

		.mark.ok { color: ${colors.light(colors.success)}; }
		.mark.failed { color: ${colors.light(colors.danger)}; }
		.mark.running { color: ${colors.light(colors.warning)}; }

		/* A task, a server or a process: its name, and under it how it went or what it's doing */
		.task .task-name,
		.process .task-name {
			display: grid;
			grid-template-columns: 1.2em minmax(0, 1fr);
			column-gap: ${space.xs};
			align-items: baseline;
			padding: ${space.xs} 2px;
		}

		.process .task-name {
			grid-template-columns: minmax(0, 1fr);
			padding-left: calc(1.2em + ${space.xs} + 2px);
		}

		.task-name .label {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.task-name .meta {
			grid-column: -2;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			font-size: 0.8em;
		}

		/* Never run: nothing to open */
		.task-name[aria-disabled='true'] {
			cursor: default;
		}

		/* Whether it runs after Claude's turns: a small switch that says so, lit while it's on */
		button.after-turns {
			flex-shrink: 0;
			padding: 0 ${space.sm};
			border: 1px solid ${colors.alpha(colors.white, 0.15)};
			border-radius: ${radius.lg};
			color: ${colors.muted};
			font-size: 0.8em;
		}

		button.after-turns.on {
			border-color: ${colors.light(colors.blue)};
			background: ${colors.alpha(colors.blue, 0.3)};
			color: inherit;
		}

		/* What one task found wrong, folded under a line that sums it up */
		details.problems {
			border-radius: ${radius.sm};
		}

		details.problems > summary {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			padding: ${space.xs} ${space.sm};
			cursor: pointer;
			list-style: none;
		}

		details.problems > summary::-webkit-details-marker {
			display: none;
		}

		details.problems > summary::before {
			content: '▸';
			color: ${colors.muted};
		}

		details.problems[open] > summary::before {
			content: '▾';
		}

		details.problems > summary .meta {
			flex: 1;
		}

		details.problems > summary button {
			padding: 0 ${space.sm};
			font-size: 0.8em;
		}

		details.problems .problem {
			padding-left: ${space.xl};
			white-space: nowrap;
		}

		details.problems .problem .message {
			white-space: nowrap;
		}

		.problem {
			display: flex;
			gap: ${space.sm};
			align-items: baseline;
			padding: ${space.xs} ${space.sm};
			text-align: left;
			background: transparent;
			white-space: normal;
			font-size: 0.9em;
		}

		.problem:hover {
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.problem .where {
			flex-shrink: 0;
			color: ${colors.light(colors.danger)};
		}

		.problem.warning .where {
			color: ${colors.light(colors.warning)};
		}

		.problem .message {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.variable {
			display: flex;
			gap: ${space.sm};
			padding: 1px ${space.sm};
			font-size: 0.85em;
		}

		.variable .where {
			flex-shrink: 0;
			color: ${colors.light(colors.blue)};
		}

		.variable .message {
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.run-head {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			flex-wrap: wrap;
			margin-bottom: ${space.sm};
		}

		/* A task's run, the panel's height under its head: over .step-output's cap, which comes later */
		.step-output.run-output {
			flex: 1;
			min-height: 0;
			margin: 0;
			max-height: none;
		}

		/* The Activity panel's turns and their steps */
		.turn {
			display: flex;
			flex-direction: column;
			border-radius: ${radius.sm};
		}

		/* The turn a catch-up tour is on */
		.turn.focused {
			box-shadow: inset 2px 0 ${colors.orange};
		}

		.turn-head {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 2px;
			padding: ${space.sm};
			text-align: left;
			background: transparent;
			white-space: normal;
		}

		.turn-head:hover {
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.turn-head .subject {
			overflow: hidden;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
		}

		.steps {
			display: flex;
			flex-direction: column;
			gap: 1px;
			margin: 0 0 ${space.sm} ${space.md};
			padding-left: ${space.sm};
			border-left: 1px solid ${colors.border};
		}

		.step-line {
			display: flex;
			align-items: baseline;
			gap: ${space.sm};
			width: 100%;
			padding: 2px ${space.xs};
			text-align: left;
			background: transparent;
			font-size: 0.9em;
		}

		.step-line:hover {
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.step-line i {
			width: 1.2em;
			text-align: center;
			opacity: 0.6;
		}

		.step-line .tool {
			color: ${colors.muted};
		}

		.step-line .what {
			flex: 1;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
		}

		.step.failed .tool, .step.failed i {
			color: ${colors.light(colors.danger)};
			opacity: 1;
		}

		.step.running .what::after {
			content: ' …';
		}

		.step-output {
			margin: 2px 0 ${space.sm} ${space.xl};
			padding: ${space.sm};
			max-height: 16em;
			overflow: auto;
			white-space: pre-wrap;
			font-size: 0.8em;
			border-radius: ${radius.sm};
			background: ${colors.alpha(colors.vantablack, 0.35)};
		}

		.verdict {
			margin: ${space.xs} 0 ${space.sm};
			padding: ${space.sm} ${space.md};
			border-left: 3px solid ${colors.gray};
			border-radius: ${radius.sm};
			background: ${colors.alpha(colors.white, 0.04)};
			font-size: 0.9em;
		}

		.verdict.current {
			border-color: ${colors.success};
		}

		.verdict.stale, .verdict.untested {
			border-color: ${colors.warning};
		}

		.verdict.failing {
			border-color: ${colors.danger};
		}

		.empty {
			padding: ${space.md};
			color: ${colors.muted};
		}
	`,
);

export default Panel;
