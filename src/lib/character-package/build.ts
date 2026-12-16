import {
	HEAD_ATLAS_PATH,
	REFERENCE_POSES,
	V1_PATHS,
	type CharacterAsset,
	type CharacterManifest,
	type CharacterPackage,
	type ReferencePose
} from '$lib/character';
import { OPTIONAL_REFERENCE_POSES } from '$lib/character/constants';
import type { GeneratedCharacter } from '$lib/api/generateCharacter';
import { assetMap, assetRecord, createCharacterAsset } from './assets';

const encoder = new TextEncoder();

async function bytes(blob: Blob): Promise<Uint8Array> {
	return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Longest edge kept for the reference images stored inside the package.
 *
 * References are generated at 4K so the baked textures get every pixel of detail, but
 * eight 4K PNGs would blow past the package size limits on their own. Nothing renders
 * from them — the mask is driven entirely by the baked atlases — so they are kept only
 * as readable provenance of what the model produced.
 */
const STORED_REFERENCE_EDGE = 1280;

async function storedReference(blob: Blob): Promise<Uint8Array> {
	if (typeof createImageBitmap !== 'function') return bytes(blob);

	const source = await createImageBitmap(blob);
	try {
		const longest = Math.max(source.width, source.height);
		if (longest <= STORED_REFERENCE_EDGE) return bytes(blob);

		const scale = STORED_REFERENCE_EDGE / longest;
		const width = Math.max(1, Math.round(source.width * scale));
		const height = Math.max(1, Math.round(source.height * scale));
		const canvas =
			typeof OffscreenCanvas !== 'undefined'
				? new OffscreenCanvas(width, height)
				: Object.assign(document.createElement('canvas'), { width, height });
		const context = canvas.getContext('2d') as
			| CanvasRenderingContext2D
			| OffscreenCanvasRenderingContext2D
			| null;
		if (!context) return bytes(blob);
		context.imageSmoothingEnabled = true;
		context.imageSmoothingQuality = 'high';
		context.drawImage(source, 0, 0, width, height);

		const resized =
			canvas instanceof OffscreenCanvas
				? await canvas.convertToBlob({ type: 'image/png' })
				: await new Promise<Blob | null>((resolve) =>
						(canvas as HTMLCanvasElement).toBlob(resolve, 'image/png')
					);
		return resized ? bytes(resized) : bytes(blob);
	} finally {
		source.close();
	}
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
		if (!reference) {
			if ((OPTIONAL_REFERENCE_POSES as readonly string[]).includes(pose)) continue;
			throw new Error(`Missing generated reference: ${pose}.`);
		}
		assets.push(
			await createCharacterAsset(
				V1_PATHS.reference(pose),
				await storedReference(reference),
				'image/png'
			)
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
	if (generated.processed.headTexture) {
		assets.push(
			await createCharacterAsset(
				HEAD_ATLAS_PATH,
				await bytes(generated.processed.headTexture),
				'image/png'
			)
		);
	}

	const mappingAsset = await createCharacterAsset(
		V1_PATHS.faceMapping,
		jsonBytes(generated.processed.mapping),
		'application/json'
	);
	assets.push(mappingAsset);

	for (const view of generated.processed.mapping.views) {
		assets.push(
			await createCharacterAsset(
				V1_PATHS.landmarks(view.pose),
				jsonBytes({
					pose: view.pose,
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
			headBand: generated.processed.mapping.headBand,
			attachments: generated.processed.headTexture
				? [
						{
							id: 'head-atlas',
							kind: 'head-atlas',
							path: HEAD_ATLAS_PATH,
							mediaType: 'image/png'
						}
					]
				: []
		},
		references: REFERENCE_POSES.filter((pose: ReferencePose) => generated.references.has(pose)).map(
			(pose: ReferencePose) => ({
				pose,
				path: V1_PATHS.reference(pose)
			})
		),
		assets: assets.map(assetRecord),
		processor: { name: 'mask-me-character-processor', version: 1 },
		metadata: { generatedReferenceCount: REFERENCE_POSES.length }
	};

	return { manifest, assets: assetMap(assets) };
}
