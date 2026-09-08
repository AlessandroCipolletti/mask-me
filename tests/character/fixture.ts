import {
	CHARACTER_FORMAT,
	CHARACTER_VERSION,
	REFERENCE_POSES,
	V1_PATHS,
	type CharacterManifest,
	type CharacterPackage
} from '../../src/lib/character';
import { assetMap, assetRecord, createCharacterAsset } from '../../src/lib/character-package';

function png(width = 1, height = 1): Uint8Array {
	const bytes = new Uint8Array(24);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
	bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8);
	new DataView(bytes.buffer).setUint32(16, width);
	new DataView(bytes.buffer).setUint32(20, height);
	return bytes;
}

export async function characterFixture(): Promise<CharacterPackage> {
	const assets = await Promise.all([
		createCharacterAsset(V1_PATHS.faceTexture, png()),
		createCharacterAsset(V1_PATHS.mouthTexture, png()),
		createCharacterAsset(V1_PATHS.faceMapping, new TextEncoder().encode('{"topology":1}')),
		...REFERENCE_POSES.flatMap((pose) => [
			createCharacterAsset(V1_PATHS.reference(pose), png()),
			createCharacterAsset(V1_PATHS.landmarks(pose), new TextEncoder().encode('{"points":[]}'))
		])
	]);
	const mapping = assets.find((asset) => asset.path === V1_PATHS.faceMapping);
	if (!mapping) throw new Error('Fixture mapping is missing');

	const manifest: CharacterManifest = {
		format: CHARACTER_FORMAT,
		version: CHARACTER_VERSION,
		characterId: '3f4f4058-fd23-4cb7-9e49-f3460df21f3e',
		displayName: 'Fixture',
		createdAt: '2026-09-08T12:00:00.000Z',
		source: { kind: 'builtin', id: 'test-fixture' },
		topology: {
			id: 'mediapipe-face-mesh-468',
			version: 1,
			vertexCount: 468,
			triangleCount: 880,
			mappingPath: V1_PATHS.faceMapping,
			checksum: mapping.sha256
		},
		renderer: {
			kind: 'face-shell-2.5d',
			faceTexture: V1_PATHS.faceTexture,
			material: { colorSpace: 'srgb', transparent: true },
			mouth: {
				mode: 'dynamic-polygon-v1',
				texture: V1_PATHS.mouthTexture,
				jawOpenThreshold: 0.08
			},
			attachments: []
		},
		references: REFERENCE_POSES.map((pose) => ({
			pose,
			path: V1_PATHS.reference(pose)
		})),
		assets: assets.map(assetRecord),
		processor: { name: 'mask-me-character-processor', version: 1 },
		metadata: {}
	};
	return { manifest, assets: assetMap(assets) };
}
