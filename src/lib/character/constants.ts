export const CHARACTER_FORMAT = 'realtime-character-mask' as const;
export const CHARACTER_VERSION = 1 as const;

export const REFERENCE_POSES = [
	'front-neutral',
	'front-open',
	'left-neutral',
	'right-neutral',
	'right-open',
	'left-profile',
	'right-profile',
	'front-crown',
	'front-wide-open',
	'left-deep-profile',
	'right-deep-profile'
] as const;

export type ReferencePose = (typeof REFERENCE_POSES)[number];

/** Steeper side views. The bake uses them when present; a failed detect does not abort. */
export const OPTIONAL_REFERENCE_POSES = ['left-deep-profile', 'right-deep-profile'] as const;
export type OptionalReferencePose = (typeof OPTIONAL_REFERENCE_POSES)[number];

export const V1_PATHS = {
	manifest: 'manifest.json',
	faceTexture: 'textures/face-albedo.png',
	mouthTexture: 'textures/mouth-interior.png',
	faceMapping: 'mapping/face-mapping.json',
	reference: (pose: ReferencePose) => `references/${pose}.png` as const,
	landmarks: (pose: ReferencePose) => `mapping/landmarks/${pose}.json` as const
} as const;

/** Head-local texture that wraps the mask past the face: ears, hair, crown and nape. */
export const HEAD_ATLAS_PATH = 'attachments/head-atlas.png' as const;

export const V1_DIRECTORIES = new Set([
	'references/',
	'textures/',
	'mapping/',
	'mapping/landmarks/',
	'attachments/'
]);

/**
 * Package ceilings. They have to clear the baked textures, which are deliberately large:
 * a 4096px face atlas plus a 2048px head atlas, both lossless PNG.
 */
export const PACKAGE_LIMITS = {
	maxCompressedBytes: 144 * 1024 * 1024,
	maxUncompressedBytes: 288 * 1024 * 1024,
	maxEntries: 64,
	maxEntryBytes: 48 * 1024 * 1024,
	maxManifestBytes: 1024 * 1024,
	maxImageDimension: 4096
} as const;

export const SHA256_PATTERN = /^sha256-[a-f0-9]{64}$/;
