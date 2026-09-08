import { describe, expect, it } from 'vitest';

import { isSafeArchivePath } from '../../src/lib/character-package';

describe('v1 archive path allowlist', () => {
	it.each([
		'../manifest.json',
		'/manifest.json',
		'C:/manifest.json',
		'references\\front-neutral.png',
		'references/../../evil.png',
		'payload.zip',
		'attachments/payload.jar',
		'unknown/file.png'
	])('rejects unsafe or unknown path %s', (path) => {
		expect(isSafeArchivePath(path)).toBe(false);
	});

	it('allows only exact core paths and image attachments', () => {
		expect(isSafeArchivePath('manifest.json')).toBe(true);
		expect(isSafeArchivePath('references/front-neutral.png')).toBe(true);
		expect(isSafeArchivePath('mapping/landmarks/right-open.json')).toBe(true);
		expect(isSafeArchivePath('attachments/hair.webp')).toBe(true);
		expect(isSafeArchivePath('mapping/', true)).toBe(true);
	});
});
