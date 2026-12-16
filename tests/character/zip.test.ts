import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { describe, expect, it } from 'vitest';

import {
	exportCharacterZip,
	importCharacterZip,
	validateCharacterPackage
} from '../../src/lib/character-package';
import { characterFixture } from './fixture';

async function archive(
	entries: readonly { path: string; value: string; password?: string }[]
): Promise<Blob> {
	const output = new BlobWriter('application/zip');
	const writer = new ZipWriter(output, { useWebWorkers: false });
	for (const entry of entries) {
		await writer.add(entry.path, new TextReader(entry.value), {
			password: entry.password,
			useWebWorkers: false
		});
	}
	return writer.close();
}

describe('safe character ZIP import/export', () => {
	it('round-trips a complete package into renderer-agnostic loaded assets', async () => {
		const fixture = await characterFixture();
		const blob = await exportCharacterZip(fixture);
		const result = await importCharacterZip(blob);

		expect(result.status).toBe('current');
		if (result.status === 'current') {
			expect(result.loaded.manifest.characterId).toBe(fixture.manifest.characterId);
			expect(result.loaded.assets.references['right-open']?.mediaType).toBe('image/png');
			expect(result.loaded.assets.faceMapping.value).toEqual({ topology: 1 });
		}
	});

	it('rejects traversal before reading a manifest', async () => {
		const blob = await archive([{ path: '../manifest.json', value: '{}' }]);
		const result = await importCharacterZip(blob);

		expect(result.status).toBe('corrupt');
		if (result.status === 'corrupt') {
			expect(result.issues[0]?.message).toMatch(/path|unsafe filename/i);
		}
	});

	it('rejects encrypted entries', async () => {
		const blob = await archive([{ path: 'manifest.json', value: '{}', password: 'not-accepted' }]);
		const result = await importCharacterZip(blob);

		expect(result.status).toBe('corrupt');
		if (result.status === 'corrupt') {
			expect(result.issues[0]?.message).toMatch(/encrypted/i);
		}
	});

	it('returns unsupported without extracting absent assets', async () => {
		const blob = await archive([
			{
				path: 'manifest.json',
				value: JSON.stringify({ format: 'realtime-character-mask', version: 2 })
			}
		]);
		const result = await importCharacterZip(blob);

		expect(result.status).toBe('unsupported');
	});

	it('detects asset hash tampering', async () => {
		const fixture = await characterFixture();
		const rawAssets = new Map(
			Array.from(fixture.assets, ([path, asset]) => [path, new Uint8Array(asset.bytes)])
		);
		const firstPath = fixture.manifest.assets[0].path;
		const tampered = rawAssets.get(firstPath);
		if (!tampered) throw new Error('Fixture asset missing');
		tampered[tampered.length - 1] ^= 1;

		const result = await validateCharacterPackage(fixture.manifest, rawAssets);
		expect(result.status).toBe('corrupt');
		if (result.status === 'corrupt') {
			expect(result.issues[0]?.message).toMatch(/SHA-256/);
		}
	});
});
