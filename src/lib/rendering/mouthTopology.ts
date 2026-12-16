import { FACE_UVS } from './faceTopology';

/**
 * The inner lip contour, in loop order.
 *
 * The MediaPipe tessellation has exactly two open boundaries: the face oval and this
 * one. Everything between the inner lips is a genuine hole in the mask, which is why the
 * character's mouth interior has to be supplied by separate geometry.
 */
export const INNER_LIP_RING = [
	14, 87, 178, 88, 95, 78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317
] as const;

/**
 * Extra samples inserted along each edge of the lip hole. The hole is small on screen but
 * it is also the most deformable part of the mask, so it earns a denser rim than the raw
 * 20 landmarks give.
 */
export const MOUTH_SEGMENTS_PER_EDGE = 3;
export const MOUTH_RING_LENGTH = INNER_LIP_RING.length * MOUTH_SEGMENTS_PER_EDGE;

/** Bands swept from the lip rim inwards and backwards to the back of the cavity. */
export const MOUTH_RING_COUNT = 4;

export const MOUTH_VERTEX_COUNT = MOUTH_RING_COUNT * MOUTH_RING_LENGTH + 1;

const THROAT_INDEX = MOUTH_RING_COUNT * MOUTH_RING_LENGTH;

function ringVertex(ring: number, position: number): number {
	return ring * MOUTH_RING_LENGTH + position;
}

export const MOUTH_INDICES = (() => {
	const indices: number[] = [];
	for (let ring = 0; ring < MOUTH_RING_COUNT - 1; ring += 1) {
		for (let position = 0; position < MOUTH_RING_LENGTH; position += 1) {
			const next = (position + 1) % MOUTH_RING_LENGTH;
			const a = ringVertex(ring, position);
			const b = ringVertex(ring, next);
			const c = ringVertex(ring + 1, position);
			const d = ringVertex(ring + 1, next);
			indices.push(a, c, b, b, c, d);
		}
	}
	for (let position = 0; position < MOUTH_RING_LENGTH; position += 1) {
		const next = (position + 1) % MOUTH_RING_LENGTH;
		indices.push(
			ringVertex(MOUTH_RING_COUNT - 1, position),
			THROAT_INDEX,
			ringVertex(MOUTH_RING_COUNT - 1, next)
		);
	}
	return new Uint16Array(indices);
})();

export const MOUTH_INDEX_COUNT = MOUTH_INDICES.length;

/**
 * Where the lip rim sits in the canonical mouth atlas.
 *
 * Reusing the face atlas UVs of the lip landmarks means the atlas keeps the natural shape
 * of a mouth instead of squashing it into a disc, and the same layout can be produced
 * from a reference image at bake time purely from its landmarks.
 */
export const MOUTH_ATLAS_RIM = (() => {
	const rim = new Float32Array(INNER_LIP_RING.length * 2);
	let minU = Infinity;
	let maxU = -Infinity;
	let minV = Infinity;
	let maxV = -Infinity;
	for (let index = 0; index < INNER_LIP_RING.length; index += 1) {
		const u = FACE_UVS[INNER_LIP_RING[index] * 2];
		const v = FACE_UVS[INNER_LIP_RING[index] * 2 + 1];
		rim[index * 2] = u;
		rim[index * 2 + 1] = v;
		minU = Math.min(minU, u);
		maxU = Math.max(maxU, u);
		minV = Math.min(minV, v);
		maxV = Math.max(maxV, v);
	}

	// Fit the rim to the atlas with a margin, so bilinear filtering at the rim never
	// reaches past the edge of the texture.
	const margin = 0.04;
	const spanU = Math.max(1e-6, maxU - minU);
	const spanV = Math.max(1e-6, maxV - minV);
	for (let index = 0; index < INNER_LIP_RING.length; index += 1) {
		rim[index * 2] = margin + ((rim[index * 2] - minU) / spanU) * (1 - margin * 2);
		rim[index * 2 + 1] = margin + ((rim[index * 2 + 1] - minV) / spanV) * (1 - margin * 2);
	}
	return rim;
})();

export const MOUTH_ATLAS_CENTER = (() => {
	let u = 0;
	let v = 0;
	for (let index = 0; index < INNER_LIP_RING.length; index += 1) {
		u += MOUTH_ATLAS_RIM[index * 2];
		v += MOUTH_ATLAS_RIM[index * 2 + 1];
	}
	return [u / INNER_LIP_RING.length, v / INNER_LIP_RING.length] as const;
})();

/**
 * How far into the rim each band sits, as a fraction of the way to the centre.
 *
 * Bake and render share this list, so whatever the warp packs into a band is exactly what
 * the cavity shows there and the mapping stays anatomical however the jaw moves.
 */
export function ringInset(ring: number): number {
	return ring / MOUTH_RING_COUNT;
}

/**
 * Resample the lip rim, straight along its edges.
 *
 * Interpolating linearly keeps the outermost band lying exactly on the boundary of the
 * hole in the face mesh, so the cavity seals it with no crack whatever the expression.
 */
export function sampleRim(
	position: number,
	read: (landmark: number, axis: number) => number,
	axis: number
): number {
	const edge = (position / MOUTH_SEGMENTS_PER_EDGE) | 0;
	const blend = (position % MOUTH_SEGMENTS_PER_EDGE) / MOUTH_SEGMENTS_PER_EDGE;
	const start = INNER_LIP_RING[edge];
	const end = INNER_LIP_RING[(edge + 1) % INNER_LIP_RING.length];
	const from = read(start, axis);
	return from + (read(end, axis) - from) * blend;
}

export const MOUTH_UVS = (() => {
	const uvs = new Float32Array(MOUTH_VERTEX_COUNT * 2);
	const readRim = (landmark: number, axis: number) => {
		const index = INNER_LIP_RING.indexOf(landmark as (typeof INNER_LIP_RING)[number]);
		return MOUTH_ATLAS_RIM[index * 2 + axis];
	};

	for (let position = 0; position < MOUTH_RING_LENGTH; position += 1) {
		const rimU = sampleRim(position, readRim, 0);
		const rimV = sampleRim(position, readRim, 1);
		for (let ring = 0; ring < MOUTH_RING_COUNT; ring += 1) {
			const inset = ringInset(ring);
			const vertex = ringVertex(ring, position);
			uvs[vertex * 2] = rimU + (MOUTH_ATLAS_CENTER[0] - rimU) * inset;
			uvs[vertex * 2 + 1] = rimV + (MOUTH_ATLAS_CENTER[1] - rimV) * inset;
		}
	}
	uvs[THROAT_INDEX * 2] = MOUTH_ATLAS_CENTER[0];
	uvs[THROAT_INDEX * 2 + 1] = MOUTH_ATLAS_CENTER[1];
	return uvs;
})();

/**
 * Lay the cavity out behind the tracked lips.
 *
 * The rim is pinned to the hole in the mask and the bands draw inwards while sinking back
 * along the mouth's own normal, so the interior reads as a rounded cavity that turns with
 * the head instead of a flat card hanging behind the lips. `depth` is supplied by the
 * caller because it tracks how far the jaw has actually dropped.
 */
export function updateMouthCavity(
	face: Float32Array,
	depth: number,
	positions: Float32Array
): void {
	const read = (landmark: number, axis: number) => face[landmark * 3 + axis];

	let centerX = 0;
	let centerY = 0;
	let centerZ = 0;
	for (let index = 0; index < INNER_LIP_RING.length; index += 1) {
		const offset = INNER_LIP_RING[index] * 3;
		centerX += face[offset];
		centerY += face[offset + 1];
		centerZ += face[offset + 2];
	}
	centerX /= INNER_LIP_RING.length;
	centerY /= INNER_LIP_RING.length;
	centerZ /= INNER_LIP_RING.length;

	// Newell's normal over the lip loop: robust on a ring that is nearly flat and gives the
	// direction the mouth is actually pointing once the head turns.
	let normalX = 0;
	let normalY = 0;
	let normalZ = 0;
	for (let index = 0; index < INNER_LIP_RING.length; index += 1) {
		const current = INNER_LIP_RING[index] * 3;
		const next = INNER_LIP_RING[(index + 1) % INNER_LIP_RING.length] * 3;
		normalX += (face[current + 1] - face[next + 1]) * (face[current + 2] + face[next + 2]);
		normalY += (face[current + 2] - face[next + 2]) * (face[current] + face[next]);
		normalZ += (face[current] - face[next]) * (face[current + 1] + face[next + 1]);
	}
	const length = Math.hypot(normalX, normalY, normalZ);
	if (length > 1e-9) {
		normalX /= length;
		normalY /= length;
		normalZ /= length;
	} else {
		normalX = 0;
		normalY = 0;
		normalZ = 1;
	}
	// Always sink away from the camera, whichever way the loop happened to wind.
	if (normalZ > 0) {
		normalX = -normalX;
		normalY = -normalY;
		normalZ = -normalZ;
	}

	for (let position = 0; position < MOUTH_RING_LENGTH; position += 1) {
		const rimX = sampleRim(position, read, 0);
		const rimY = sampleRim(position, read, 1);
		const rimZ = sampleRim(position, read, 2);

		for (let ring = 0; ring < MOUTH_RING_COUNT; ring += 1) {
			const inset = ringInset(ring);
			const sink = depth * Math.sin((inset * Math.PI) / 2);
			const vertex = ringVertex(ring, position) * 3;
			positions[vertex] = rimX + (centerX - rimX) * inset + normalX * sink;
			positions[vertex + 1] = rimY + (centerY - rimY) * inset + normalY * sink;
			positions[vertex + 2] = rimZ + (centerZ - rimZ) * inset + normalZ * sink;
		}
	}

	positions[THROAT_INDEX * 3] = centerX + normalX * depth;
	positions[THROAT_INDEX * 3 + 1] = centerY + normalY * depth;
	positions[THROAT_INDEX * 3 + 2] = centerZ + normalZ * depth;
}
