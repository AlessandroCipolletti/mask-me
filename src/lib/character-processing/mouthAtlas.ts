import {
	INNER_LIP_RING,
	MOUTH_INDICES,
	MOUTH_RING_COUNT,
	MOUTH_RING_LENGTH,
	MOUTH_UVS,
	MOUTH_VERTEX_COUNT,
	ringInset,
	sampleRim
} from '$lib/rendering/mouthTopology';
import { drawWarpedTriangle } from './triangleWarp';
import type { DetectedReference } from './types';

export const MOUTH_ATLAS_WIDTH = 2048;
export const MOUTH_ATLAS_HEIGHT = 1024;

/** Shows through wherever the warp leaves a sliver, and reads as the back of the throat. */
const THROAT = '#140708';

type Point = readonly [number, number];

/**
 * Lay the mouth interior of a reference out in canonical mouth space.
 *
 * The cavity mesh and this bake build the same rings — resampled lip rim, then bands
 * drawn towards the centre of the opening — so a band of the atlas holds exactly the part
 * of the reference's mouth that the matching band of the cavity will show. The teeth stay
 * at the teeth and the tongue stays on the floor of the mouth however the jaw moves,
 * which a rectangular crop stretched over a billboard could never manage.
 *
 * Only the inside of the lips is ever sampled, so the character's own lips are not baked
 * into the cavity and then drawn a second time behind the real ones.
 */
export function bakeMouthAtlas(reference: DetectedReference): OffscreenCanvas | HTMLCanvasElement {
	const width = MOUTH_ATLAS_WIDTH;
	const height = MOUTH_ATLAS_HEIGHT;
	const canvas =
		typeof OffscreenCanvas !== 'undefined'
			? new OffscreenCanvas(width, height)
			: Object.assign(document.createElement('canvas'), { width, height });
	const context = canvas.getContext('2d') as
		| CanvasRenderingContext2D
		| OffscreenCanvasRenderingContext2D
		| null;
	if (!context) throw new Error('Canvas 2D is unavailable.');
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.fillStyle = THROAT;
	context.fillRect(0, 0, width, height);

	const imageWidth = reference.image.width;
	const imageHeight = reference.image.height;
	const readLandmark = (landmark: number, axis: number) => {
		const point = reference.landmarks[landmark];
		return axis === 0 ? point.x * imageWidth : point.y * imageHeight;
	};

	let centerX = 0;
	let centerY = 0;
	for (const landmark of INNER_LIP_RING) {
		centerX += readLandmark(landmark, 0);
		centerY += readLandmark(landmark, 1);
	}
	centerX /= INNER_LIP_RING.length;
	centerY /= INNER_LIP_RING.length;

	const source = new Float32Array(MOUTH_VERTEX_COUNT * 2);
	for (let position = 0; position < MOUTH_RING_LENGTH; position += 1) {
		const rimX = sampleRim(position, readLandmark, 0);
		const rimY = sampleRim(position, readLandmark, 1);
		for (let ring = 0; ring < MOUTH_RING_COUNT; ring += 1) {
			const inset = ringInset(ring);
			const vertex = ring * MOUTH_RING_LENGTH + position;
			source[vertex * 2] = rimX + (centerX - rimX) * inset;
			source[vertex * 2 + 1] = rimY + (centerY - rimY) * inset;
		}
	}
	source[(MOUTH_VERTEX_COUNT - 1) * 2] = centerX;
	source[(MOUTH_VERTEX_COUNT - 1) * 2 + 1] = centerY;

	const point = (vertex: number): Point => [source[vertex * 2], source[vertex * 2 + 1]];
	const target = (vertex: number): Point => [
		MOUTH_UVS[vertex * 2] * width,
		MOUTH_UVS[vertex * 2 + 1] * height
	];

	for (let offset = 0; offset < MOUTH_INDICES.length; offset += 3) {
		const a = MOUTH_INDICES[offset];
		const b = MOUTH_INDICES[offset + 1];
		const c = MOUTH_INDICES[offset + 2];
		drawWarpedTriangle(
			context,
			reference.image,
			[point(a), point(b), point(c)],
			[target(a), target(b), target(c)]
		);
	}

	return canvas;
}
