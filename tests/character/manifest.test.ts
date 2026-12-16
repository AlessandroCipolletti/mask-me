import { describe, expect, it } from 'vitest';

import {
	OPTIONAL_REFERENCE_POSES,
	REFERENCE_POSES,
	validateCharacterManifest
} from '../../src/lib/character';
import { characterFixture } from './fixture';

describe('v1 character manifest', () => {
	it('accepts a complete current manifest', async () => {
		const fixture = await characterFixture();
		const result = validateCharacterManifest(fixture.manifest);

		expect(result.status).toBe('current');
	});

	it('distinguishes a newer version from corruption', async () => {
		const fixture = await characterFixture();
		const result = validateCharacterManifest({ ...fixture.manifest, version: 2 });

		expect(result).toEqual({
			status: 'unsupported',
			format: 'realtime-character-mask',
			version: 2,
			supportedVersion: 1
		});
	});

	it('classifies malformed current manifests as corrupt', async () => {
		const fixture = await characterFixture();
		const result = validateCharacterManifest({
			...fixture.manifest,
			references: fixture.manifest.references.slice(
				0,
				REFERENCE_POSES.length - OPTIONAL_REFERENCE_POSES.length - 1
			)
		});

		expect(result.status).toBe('corrupt');
		if (result.status === 'corrupt') {
			expect(result.issues.some((issue) => issue.path === 'references')).toBe(true);
		}
	});

	it('rejects a topology checksum not bound to the mapping asset', async () => {
		const fixture = await characterFixture();
		const result = validateCharacterManifest({
			...fixture.manifest,
			topology: {
				...fixture.manifest.topology,
				checksum: `sha256-${'0'.repeat(64)}`
			}
		});

		expect(result.status).toBe('corrupt');
		if (result.status === 'corrupt') {
			expect(result.issues).toContainEqual(expect.objectContaining({ path: 'topology.checksum' }));
		}
	});
});
