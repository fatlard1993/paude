import { addPush, getPushKey } from './api';
import { identity } from './identity';
import { DESKTOP_KEY, desktopNotificationsOn, remember } from './storage';

let registration = null;

// Served from client/ under a fixed name, so the path holds across builds
const ICON = '/icon-192.png';

export const registerNotificationWorker = async () => {
	try {
		// Missing in Android's WebView, where the optional chain leaves notifications to the plain constructor
		// eslint-disable-next-line compat/compat
		registration = await navigator.serviceWorker?.register('/sw.js');
	} catch {
		registration = null;
	}
	// Left again on each load: it lasts as long as the login it was left with, and the browser may have made a new one
	if (desktopNotificationsOn()) await startPush();
};

const sameKey = (buffer, key) =>
	Boolean(buffer) &&
	btoa(String.fromCharCode(...new Uint8Array(buffer)))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '') === key;

// Alerts that come with no page open, through the browser's push service. Why they can't, in words, or null
const startPush = async () => {
	if (!identity()?.owner) return null;
	if (!registration?.pushManager) return "this browser can't take them";

	try {
		const { body } = await getPushKey();

		if (!body?.key) return "paude didn't give its key";

		// Registered already, so it's here
		// eslint-disable-next-line compat/compat
		const active = await navigator.serviceWorker.ready;
		let subscription = await active.pushManager.getSubscription();

		// Made with the key of a paude that was here before
		if (subscription && !sameKey(subscription.options.applicationServerKey, body.key)) {
			await subscription.unsubscribe();
			subscription = null;
		}
		subscription ??= await active.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: body.key });

		const { response, body: refused } = await addPush(subscription.toJSON());

		return response?.ok ? null : String(refused || "paude didn't keep it");
	} catch (error) {
		return error.message;
	}
};

// Ended in the browser, it's ended everywhere: the push service tells paude so at the next alert
const stopPush = async () => {
	const subscription = await registration?.pushManager?.getSubscription();

	await subscription?.unsubscribe();
};

// The bell pressed: { on, why }, `why` in words when what was asked for couldn't all be had
export const toggleNotifications = async () => {
	if (desktopNotificationsOn()) {
		remember(DESKTOP_KEY, '');

		try {
			await stopPush();
		} catch (error) {
			return { on: false, why: `Alerts may still come with paude closed, until you block them: ${error.message}` };
		}

		return { on: false };
	}
	if (!('Notification' in window))
		return {
			on: false,
			why: 'This browser shows no notifications. On an iPhone or iPad, add paude to the Home Screen (Share, then Add to Home Screen) and open it from there.',
		};
	if ((await Notification.requestPermission()) !== 'granted')
		return {
			on: false,
			why: "Notifications are blocked for paude: allow them in the browser's settings for this page.",
		};

	remember(DESKTOP_KEY, 'yes');

	const missing = await startPush();

	return { on: true, ...(missing && { why: `Alerts come only while paude is open here: ${missing}.` }) };
};

export const showNotification = async ({ title, body, tag, url }) => {
	if (!desktopNotificationsOn()) return false;

	try {
		if (registration) {
			await registration.showNotification(title, { body, tag, icon: ICON, data: { url } });
		} else {
			const notification = new Notification(title, { body, tag, icon: ICON });

			notification.onclick = () => {
				window.focus();
				if (url) window.location.href = url;
			};
		}

		return true;
	} catch {
		return false;
	}
};
