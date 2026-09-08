export const CHARACTER_FORMAT = 'realtime-character-mask' as const;
export const CHARACTER_VERSION = 1 as const;

export const REFERENCE_POSES = [
	'front-neutral',
	'front-open',
	'left-neutral',
	'right-neutral',
	'right-open'
] as const;

export type ReferencePose = (typeof REFERENCE_POSES)[number];

export const V1_PATHS = {
	manifest: 'manifest.json',
	faceTexture: 'textures/face-albedo.png',
	mouthTexture: 'textures/mouth-interior.png',
	faceMapping: 'mapping/face-mapping.json',
	reference: (pose: ReferencePose) => `references/${pose}.png` as const,
	landmarks: (pose: ReferencePose) => `mapping/landmarks/${pose}.json` as const
} as const;

export const V1_DIRECTORIES = new Set([
	'references/',
	'textures/',
	'mapping/',
	'mapping/landmarks/',
	'attachments/'
]);

export const PACKAGE_LIMITS = {
	maxCompressedBytes: 80 * 1024 * 1024,
	maxUncompressedBytes: 160 * 1024 * 1024,
	maxEntries: 64,
	maxEntryBytes: 32 * 1024 * 1024,
	maxManifestBytes: 1024 * 1024,
	maxImageDimension: 4096
} as const;

export const SHA256_PATTERN = /^sha256-[a-f0-9]{64}$/;
