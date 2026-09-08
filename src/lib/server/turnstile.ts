import { ApiException } from './errors';

interface TurnstileResult {
	success?: boolean;
	hostname?: string;
	'error-codes'?: string[];
}

export async function enforceTurnstile(options: {
	secret?: string;
	token?: string;
	remoteIp?: string;
	expectedHostname?: string;
	fetch?: typeof globalThis.fetch;
}): Promise<void> {
	const secret = options.secret?.trim();
	if (!secret) return;
	if (!options.token) {
		throw new ApiException(400, 'TURNSTILE_REQUIRED', 'A Turnstile token is required.');
	}

	const body = new FormData();
	body.set('secret', secret);
	body.set('response', options.token);
	if (options.remoteIp) body.set('remoteip', options.remoteIp);
	body.set('idempotency_key', crypto.randomUUID());

	let response: Response;
	try {
		response = await (options.fetch ?? globalThis.fetch)(
			'https://challenges.cloudflare.com/turnstile/v0/siteverify',
			{ method: 'POST', body }
		);
	} catch {
		throw new ApiException(502, 'UPSTREAM_ERROR', 'Turnstile verification is unavailable.');
	}

	if (!response.ok) {
		throw new ApiException(502, 'UPSTREAM_ERROR', 'Turnstile verification is unavailable.');
	}

	const result = (await response.json()) as TurnstileResult;
	const hostnameMatches =
		!options.expectedHostname || result.hostname === options.expectedHostname.trim();
	if (!result.success || !hostnameMatches) {
		throw new ApiException(403, 'TURNSTILE_FAILED', 'Turnstile verification failed.');
	}
}
