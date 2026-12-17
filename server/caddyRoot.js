// Caddy's `tls internal` signs with its own authority, which a phone trusts only once that authority's root is installed
// on it. Caddy's admin API hands the root out to anyone on this machine, where its file needn't be readable to paude.
const ADMIN_TIMEOUT_MS = 1000;

// CADDY_ADMIN is Caddy's own name for where its admin API listens
const adminUrl = () => {
	const address = process.env.CADDY_ADMIN || 'localhost:2019';

	return /^https?:\/\//.test(address) ? address : `http://${address}`;
};

// The root as DER bytes, which every phone installs, or null when no Caddy with a local authority answers
export const caddyRoot = async () => {
	try {
		const response = await fetch(`${adminUrl()}/pki/ca/local`, { signal: AbortSignal.timeout(ADMIN_TIMEOUT_MS) });

		if (!response.ok) return null;

		const pem = (await response.json()).root_certificate;
		const body = pem?.match(/-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/)?.[1];

		return body ? Buffer.from(body.replace(/\s/g, ''), 'base64') : null;
	} catch {
		return null;
	}
};
