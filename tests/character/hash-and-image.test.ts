import { describe, expect, it } from 'vitest';

import { equalDigest, inspectImage, sha256 } from '../../src/lib/character-package';

describe('character asset integrity', () => {
	it('computes prefixed SHA-256 digests', async () => {
		const digest = await sha256(new TextEncoder().encode('abc'));

		expect(digest).toBe('sha256-ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
		expect(equalDigest(digest, digest)).toBe(true);
		expect(equalDigest(digest, digest.replace(/.$/, '0'))).toBe(false);
	});

	it('reads PNG dimensions from magic bytes', () => {
		const bytes = new Uint8Array(24);
		bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
		new DataView(bytes.buffer).setUint32(16, 2048);
		new DataView(bytes.buffer).setUint32(20, 1024);

		expect(inspectImage(bytes, 'image/png')).toEqual({ width: 2048, height: 1024 });
		expect(() => inspectImage(bytes, 'image/webp')).toThrow(/media type/);
	});

	it('rejects dimensions over the decoder safety limit', () => {
		const bytes = new Uint8Array(24);
		bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
		new DataView(bytes.buffer).setUint32(16, 4097);
		new DataView(bytes.buffer).setUint32(20, 1);

		expect(() => inspectImage(bytes, 'image/png')).toThrow(/supported limits/);
	});
});
