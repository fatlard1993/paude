import { Button, Elem, Input, View, styled } from '@vanilla-bean/components';

import { certificateSteps } from '../shared/certificateSteps';
import { login } from './api';
import { installedAsApp } from './certificate';

const Card = styled(
	Elem,
	({ colors, fonts, space }) => `
		margin: auto;
		width: min(340px, calc(100% - 32px));
		display: flex;
		flex-direction: column;
		gap: ${space.md};

		.title {
			font-size: 1.4em;
			font-weight: bold;
		}

		.message {
			min-height: 1.2em;
			color: ${colors.light(colors.danger)};
		}

		.hint {
			color: ${colors.muted};
		}

		code {
			${fonts.code}
			white-space: nowrap;
		}
	`,
);

export default class Login extends View {
	build() {
		const card = new Card({ appendTo: this });

		new Elem({ appendTo: card, addClass: 'title', textContent: 'paude' });

		if (this.options.certificate && !installedAsApp()) this.certificateHint(card);

		if (this.options.inviteEnded) {
			new Elem({
				appendTo: card,
				addClass: 'message',
				textContent: 'Your invite has ended: it expired or was revoked. Ask whoever invited you for a new link.',
			});

			const owner = new Button({
				appendTo: card,
				textContent: "I'm the owner",
				onPointerPress: () => {
					owner.elem.remove();
					this.passwordForm(card);
				},
			});

			return;
		}

		if (!this.options.passwordSet) {
			const hint = new Elem({ appendTo: card, addClass: 'hint' });

			hint.elem.innerHTML =
				'No password is set. On this machine, <code>paude web</code> opens this page logged in. To log in from elsewhere, run <code>bun run set-password</code> in the paude folder.';

			return;
		}

		this.passwordForm(card);
	}

	// Behind Caddy's own authority the page warns until the phone trusts it, and won't install as an app till then
	certificateHint(card) {
		const hint = new Elem({ appendTo: card, addClass: 'hint' });

		hint.elem.append('A warning about this page, or no Install app? ');
		const link = new Elem({
			appendTo: hint,
			tag: 'a',
			textContent: "Install paude's certificate",
			attributes: { href: this.options.certificate },
		});
		const steps = new Elem({ appendTo: hint, tag: 'ol' });

		// The download goes on; the steps for this device appear beside it, for when it's done
		link.elem.addEventListener('click', () => {
			if (!steps.elem.childElementCount)
				certificateSteps().forEach(step => new Elem({ appendTo: steps, tag: 'li', textContent: step }));
		});
	}

	passwordForm(card) {
		this.password = new Input({
			appendTo: card,
			type: 'password',
			placeholder: 'Password',
			attributes: { 'aria-label': 'Password', autocomplete: 'current-password', autofocus: true },
			onKeyDown: event => {
				if (event.key === 'Enter') this.login();
			},
		});
		this.button = new Button({ appendTo: card, textContent: 'Log in', onPointerPress: () => this.login() });
		this.message = new Elem({ appendTo: card, addClass: 'message' });
	}

	async login() {
		const password = this.password.options.value;

		if (!password || this.busy) return;

		this.busy = true;
		this.message.elem.textContent = '';

		const { response } = await login(password);

		this.busy = false;

		if (response?.ok) return window.location.reload();

		this.password.options.value = '';
		this.message.elem.textContent =
			response?.status === 429
				? `Too many tries. Wait ${response.headers.get('retry-after')}s.`
				: 'That password is not right.';
	}
}
