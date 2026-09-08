import { describe, expect, it } from 'vitest';
import { signJobToken, verifyJobToken } from '../../src/lib/server/job-token';

describe('job tokens', () => {
	const secret = 'this-is-a-test-secret-with-more-than-32-characters';

	it('round-trips a signed canonical job', async () => {
		const token = await signJobToken(
			{
				requestId: 'request-123',
				model: 'fal-ai/nano-banana-2',
				kind: 'canonical'
			},
			secret,
			300
		);
		const payload = await verifyJobToken(token, secret);
		expect(payload.requestId).toBe('request-123');
		expect(payload.kind).toBe('canonical');
	});

	it('rejects tampering', async () => {
		const token = await signJobToken(
			{
				requestId: 'request-123',
				model: 'fal-ai/nano-banana-2',
				kind: 'canonical'
			},
			secret,
			300
		);
		await expect(verifyJobToken(`${token}x`, secret)).rejects.toThrow(/invalid or expired/i);
	});
});
