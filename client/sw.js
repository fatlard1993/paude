// Shows notifications: for an open page, since phones don't allow the Notification constructor, and for what paude
// pushes while no page is open. Plain JavaScript, served as it is.
self.addEventListener('push', event => {
	const { id, title, body, url } = event.data?.json() ?? {};

	if (!title) return;

	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
			// In front of whoever has it open already
			if (windows.some(page => page.visibilityState === 'visible' && page.url.endsWith(url))) return undefined;

			// The page's own alert of the same news has this tag too, so the two are one
			return self.registration.showNotification(title, {
				body,
				tag: `paude-watch-${id}`,
				icon: '/icon-192.png',
				data: { url },
			});
		}),
	);
});

self.addEventListener('notificationclick', event => {
	event.notification.close();

	const url = event.notification.data?.url ?? '/';

	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
			const open = windows[0];

			if (!open) return self.clients.openWindow(url);

			return open.focus().then(focused => focused.navigate?.(url));
		}),
	);
});
