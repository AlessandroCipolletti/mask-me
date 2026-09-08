import { describe, expect, it } from 'vitest';
import { submitJob } from '../../src/lib/server/jobs';
import type {
	CharacterImageProvider,
	ProviderJob,
	ProviderStatus
} from '../../src/lib/server/character-image-provider';

class MockProvider implements CharacterImageProvider {
	async submitCanonical(): Promise<ProviderJob> {
		return { requestId: 'request-123', model: 'fal-ai/nano-banana-2' };
	}
	async submitReference(): Promise<ProviderJob> {
		return { requestId: 'request-456', model: 'fal-ai/nano-banana-2/edit' };
	}
	async status(): Promise<ProviderStatus> {
		return { state: 'completed' };
	}
	async result() {
		return [{ url: 'https://example.com/character.png', contentType: 'image/png' }];
	}
	async cancel(): Promise<void> {}
}

describe('image job API orchestration', () => {
	it('submits a canonical job without exposing provider credentials', async () => {
		const request = new Request('http://localhost/api/jobs', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ type: 'canonical', prompt: 'A friendly orange cat' })
		});
		const response = await submitJob(
			{
				request,
				platform: {
					env: {
						FAL_KEY: 'fal-secret',
						JOB_TOKEN_SECRET: 'a-test-secret-that-is-longer-than-thirty-two-characters'
					},
					context: {
						waitUntil() {},
						passThroughOnException() {}
					},
					caches: {} as App.Platform['caches']
				},
				getClientAddress: () => '127.0.0.1'
			},
			() => new MockProvider()
		);
		const body = (await response.json()) as {
			ok: boolean;
			data: { requestId: string; jobToken: string };
		};
		expect(response.status).toBe(202);
		expect(body.ok).toBe(true);
		expect(body.data.requestId).toBe('request-123');
		expect(body.data.jobToken).not.toContain('fal-secret');
	});
});
