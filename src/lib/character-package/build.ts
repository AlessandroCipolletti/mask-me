import {
	REFERENCE_POSES,
	V1_PATHS,
	type CharacterAsset,
	type CharacterManifest,
	type CharacterPackage,
	type ReferencePose
} from '$lib/character';
import type { GeneratedCharacter } from '$lib/api/generateCharacter';
import { assetMap, assetRecord, createCharacterAsset } from './assets';

const encoder = new TextEncoder();

async function bytes(blob: Blob): Promise<Uint8Array> {
	return new Uint8Array(await blob.arrayBuffer());
}

function jsonBytes(value: unknown): Uint8Array {
	return encoder.encode(`${JSON.stringify(value, null, 2)}\n`);
}

function displayName(description: string): string {
	const compact = description.trim().replace(/\s+/g, ' ');
	const firstSentence = compact.split(/[.!?]/u)[0] ?? compact;
	return firstSentence.slice(0, 80) || 'Generated character';
}

export async function buildCharacterPackage(
	generated: GeneratedCharacter
): Promise<CharacterPackage> {
	const assets: CharacterAsset[] = [];
	for (const pose of REFERENCE_POSES) {
		const reference = generated.references.get(pose);
		if (!reference) throw new Error(`Missing generated reference: ${pose}.`);
		assets.push(
			await createCharacterAsset(V1_PATHS.reference(pose), await bytes(reference), 'image/png')
		);
	}

	assets.push(
		await createCharacterAsset(
			V1_PATHS.faceTexture,
			await bytes(generated.processed.faceTexture),
			'image/png'
		)
	);
	if (!generated.processed.mouthTexture) throw new Error('The generated mouth texture is missing.');
	assets.push(
		await createCharacterAsset(
			V1_PATHS.mouthTexture,
			await bytes(generated.processed.mouthTexture),
			'image/png'
		)
	);

	const mappingAsset = await createCharacterAsset(
		V1_PATHS.faceMapping,
		jsonBytes(generated.processed.mapping),
		'application/json'
	);
	assets.push(mappingAsset);

	for (const pose of REFERENCE_POSES) {
		const view = generated.processed.mapping.views.find((item) => item.pose === pose);
		if (!view) throw new Error(`Missing generated landmarks: ${pose}.`);
		assets.push(
			await createCharacterAsset(
				V1_PATHS.landmarks(pose),
				jsonBytes({
					pose,
					landmarks: view.landmarks,
					matrix: view.matrix,
					yawDegrees: view.yawDegrees,
					mouthAperture: view.mouthAperture
				}),
				'application/json'
			)
		);
	}

	const manifest: CharacterManifest = {
		format: 'realtime-character-mask',
		version: 1,
		characterId: crypto.randomUUID(),
		displayName: displayName(generated.description),
		createdAt: new Date().toISOString(),
		source: {
			kind: 'fal',
			provider: 'fal',
			model: 'fal-ai/nano-banana-2',
			originalPrompt: generated.description
		},
		topology: {
			id: 'mediapipe-face-mesh-468',
			version: 1,
			vertexCount: 468,
			triangleCount: 880,
			mappingPath: V1_PATHS.faceMapping,
			checksum: mappingAsset.sha256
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
		references: REFERENCE_POSES.map((pose: ReferencePose) => ({
			pose,
			path: V1_PATHS.reference(pose)
		})),
		assets: assets.map(assetRecord),
		processor: { name: 'mask-me-character-processor', version: 1 },
		metadata: { generatedReferenceCount: REFERENCE_POSES.length }
	};

	return { manifest, assets: assetMap(assets) };
}
