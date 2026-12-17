import { Dialog, Notify } from '@vanilla-bean/components';

import { phoneLink } from './api';
import { element } from './dom';

// A QR code that opens paude on a phone, logged in, at `to` (a session, arcade or project's path) when given
export const openOnPhone = async (to = '') => {
	const { response, body } = await phoneLink(to);

	if (!response?.ok)
		return new Notify({
			intent: 'warning',
			content: (typeof body === 'string' && body) || "Couldn't make a link for a phone",
			timeout: 0,
		});

	const code = Object.assign(element('img'), {
		src: `/api/qr?text=${encodeURIComponent(body.link)}`,
		alt: 'A QR code that opens paude on your phone',
		width: 280,
		height: 280,
	});
	const wrap = element('div');

	code.style.cssText = 'display: block; margin: 0 auto 12px; border-radius: 8px;';
	wrap.style.cssText = 'max-width: 340px; margin: 0 auto;';
	wrap.append(
		code,
		element(
			'p',
			undefined,
			"Point the phone's camera at it. It logs the phone in once, within 10 minutes, and offers paude's certificate first if the phone doesn't trust it yet.",
		),
	);

	const dialog = new Dialog({
		size: 'fit',
		header: 'Open on your phone',
		body: wrap,
		buttons: ['Done'],
		onButtonPress: () => dialog.close(),
	});
};
