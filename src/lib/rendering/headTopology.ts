import { FACE_INDICES, FACE_UVS, FACE_VERTEX_COUNT } from './faceTopology';
import { headSurfacePoint, type HeadBasis } from './headAlignment';

/**
 * MediaPipe's face-oval contour, walked as a closed loop starting at the mid forehead
 * and running down the right side of the image. This is the rim where the tracked mask
 * currently stops, so it is also where the skull extension is welded on.
 */
export const FACE_OVAL_RING = [
	10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148,
	176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109
] as const;

/**
 * Extra samples inserted along each face-oval edge.
 *
 * The rim only has 36 landmarks, which is far too coarse for the silhouette of a whole
 * head: the outline of the mask against the video would read as a visible polygon. The
 * inserted samples are placed by straight interpolation along the rim edges, which are
 * real edges of the face triangulation, so the seam still lies exactly on the original
 * mask boundary and no crack can open between the two.
 */
export const SKULL_SEGMENTS_PER_EDGE = 3;
export const SKULL_RING_LENGTH = FACE_OVAL_RING.length * SKULL_SEGMENTS_PER_EDGE;
const RING_LENGTH = SKULL_RING_LENGTH;

/**
 * Vertices stored per ring: one more than the ring has distinct positions.
 *
 * The extra vertex sits exactly on top of position 0 but carries u = 1 instead of u = 0.
 * Without it the quad that closes the ring would run its UVs from the last column back to
 * zero, dragging a mirrored copy of the whole strip across the seam — which starts at the
 * mid forehead and runs over the crown, about the worst place to put an artefact.
 */
export const SKULL_RING_STRIDE = RING_LENGTH + 1;

/** Bands swept from the face rim around to the back of the skull. */
export const SKULL_RING_COUNT = 8;

/**
 * Ring 0 is a copy of the face-oval landmarks rather than the landmarks themselves.
 * Ring SKULL_RING_COUNT is the back pole, where every position converges.
 */
export const SKULL_VERTEX_COUNT = (SKULL_RING_COUNT + 1) * SKULL_RING_STRIDE;
export const HEAD_VERTEX_COUNT = FACE_VERTEX_COUNT + SKULL_VERTEX_COUNT;

export function skullVertexIndex(ring: number, position: number): number {
	return FACE_VERTEX_COUNT + ring * SKULL_RING_STRIDE + position;
}

function ringVertex(ring: number, position: number): number {
	return skullVertexIndex(ring, position);
}

/** Index within a skull-only position buffer (not the merged mesh). */
function bandVertex(ring: number, position: number): number {
	return ring * SKULL_RING_STRIDE + position;
}

function buildSkullIndices(): Uint16Array {
	const indices = new Uint16Array(SKULL_RING_COUNT * RING_LENGTH * 6);
	let cursor = 0;

	for (let ring = 0; ring < SKULL_RING_COUNT; ring += 1) {
		for (let position = 0; position < RING_LENGTH; position += 1) {
			const next = position + 1;
			const near = ringVertex(ring, position);
			const nearNext = ringVertex(ring, next);
			const far = ringVertex(ring + 1, position);
			const farNext = ringVertex(ring + 1, next);

			indices[cursor++] = near;
			indices[cursor++] = far;
			indices[cursor++] = nearNext;
			indices[cursor++] = nearNext;
			indices[cursor++] = far;
			indices[cursor++] = farNext;
		}
	}

	return indices;
}

export const SKULL_INDICES = buildSkullIndices();
export const FACE_INDEX_COUNT = FACE_INDICES.length;
export const SKULL_INDEX_COUNT = SKULL_INDICES.length;

export const HEAD_INDICES = (() => {
	const merged = new Uint16Array(FACE_INDEX_COUNT + SKULL_INDEX_COUNT);
	merged.set(FACE_INDICES, 0);
	merged.set(SKULL_INDICES, FACE_INDEX_COUNT);
	return merged;
})();

/** Canonical UV for a band vertex: position around the rim, then ring toward the back. */
export function skullBandUv(ring: number, position: number): { u: number; v: number } {
	return {
		u: position / RING_LENGTH,
		v: ring / SKULL_RING_COUNT
	};
}

/** Static strip UVs for the skull band. Never change at runtime. */
export const HEAD_UVS = (() => {
	const uvs = new Float32Array(HEAD_VERTEX_COUNT * 2);
	uvs.set(FACE_UVS, 0);
	for (let ring = 0; ring <= SKULL_RING_COUNT; ring += 1) {
		for (let position = 0; position < SKULL_RING_STRIDE; position += 1) {
			const vertex = ringVertex(ring, position);
			const { u, v } = skullBandUv(ring, position);
			uvs[vertex * 2] = u;
			uvs[vertex * 2 + 1] = v;
		}
	}
	return uvs;
})();

const surface = { x: 0, y: 0, z: 0 };

/** Resample the face-oval rim at `position`, straight along its edges. */
export function sampleFaceOvalRim(
	positions: Float32Array,
	rawPosition: number
): { x: number; y: number; z: number } {
	const position = rawPosition % RING_LENGTH;
	const edge = (position / SKULL_SEGMENTS_PER_EDGE) | 0;
	const blend = (position % SKULL_SEGMENTS_PER_EDGE) / SKULL_SEGMENTS_PER_EDGE;
	const start = FACE_OVAL_RING[edge] * 3;
	const end = FACE_OVAL_RING[(edge + 1) % FACE_OVAL_RING.length] * 3;
	return {
		x: positions[start] + (positions[end] - positions[start]) * blend,
		y: positions[start + 1] + (positions[end + 1] - positions[start + 1]) * blend,
		z: positions[start + 2] + (positions[end + 2] - positions[start + 2]) * blend
	};
}

/** Turn a rim point into a unit direction in head-local space. */
export function rimToLocal(
	rimX: number,
	rimY: number,
	rimZ: number,
	basis: HeadBasis
): { localX: number; localY: number; localZ: number } | null {
	const dx = rimX - basis.centerX;
	const dy = rimY - basis.centerY;
	const dz = rimZ - basis.centerZ;

	const localX = (dx * basis.rightX + dy * basis.rightY + dz * basis.rightZ) / basis.radiusRight;
	const localY = (dx * basis.upX + dy * basis.upY + dz * basis.upZ) / basis.radiusUp;
	const localZ =
		(dx * basis.forwardX + dy * basis.forwardY + dz * basis.forwardZ) / basis.radiusForward;

	const length = Math.hypot(localX, localY, localZ);
	if (!(length > 1e-6)) return null;
	return { localX: localX / length, localY: localY / length, localZ: localZ / length };
}

/**
 * Rotate a rim direction toward the back pole along a great circle.
 *
 * `ring` runs from 0 at the seam to SKULL_RING_COUNT at the back. The bake and the
 * renderer share this path so a strip row always means the same part of the head.
 */
export function sweepDirection(
	localX: number,
	localY: number,
	localZ: number,
	ring: number,
	ringCount = SKULL_RING_COUNT
): { dirX: number; dirY: number; dirZ: number; t: number } {
	const t = ring / ringCount;
	if (ring <= 0) return { dirX: localX, dirY: localY, dirZ: localZ, t: 0 };

	const sweep = Math.acos(Math.min(1, Math.max(-1, -localZ)));
	const sweepSine = Math.sin(sweep);
	if (sweepSine <= 1e-4) return { dirX: localX, dirY: localY, dirZ: localZ, t };

	const near = Math.sin((1 - t) * sweep) / sweepSine;
	const far = Math.sin(t * sweep) / sweepSine;
	let dirX = localX * near;
	let dirY = localY * near;
	let dirZ = localZ * near - far;
	const norm = Math.hypot(dirX, dirY, dirZ);
	if (norm > 1e-6) {
		dirX /= norm;
		dirY /= norm;
		dirZ /= norm;
	}
	return { dirX, dirY, dirZ, t };
}

/**
 * Lay the skull band out in world space.
 *
 * Ring 0 is pinned to the face oval. Each outward ring follows the shared sweep and is
 * relaxed onto the fitted ellipsoid, carrying any expression residual from the rim only
 * into the first bands.
 */
export function writeSkullBand(
	facePositions: Float32Array,
	basis: HeadBasis,
	out: Float32Array
): void {
	for (let position = 0; position < SKULL_RING_STRIDE; position += 1) {
		const rim = sampleFaceOvalRim(facePositions, position);
		const local = rimToLocal(rim.x, rim.y, rim.z, basis);
		if (!local) continue;

		const seam = bandVertex(0, position) * 3;
		out[seam] = rim.x;
		out[seam + 1] = rim.y;
		out[seam + 2] = rim.z;

		headSurfacePoint(basis, local.localX, local.localY, local.localZ, surface);
		const residualX = rim.x - surface.x;
		const residualY = rim.y - surface.y;
		const residualZ = rim.z - surface.z;

		for (let ring = 1; ring <= SKULL_RING_COUNT; ring += 1) {
			const { dirX, dirY, dirZ, t } = sweepDirection(
				local.localX,
				local.localY,
				local.localZ,
				ring
			);
			headSurfacePoint(basis, dirX, dirY, dirZ, surface);
			const relax = (1 - t) * (1 - t);
			const vertex = bandVertex(ring, position) * 3;
			out[vertex] = surface.x + residualX * relax;
			out[vertex + 1] = surface.y + residualY * relax;
			out[vertex + 2] = surface.z + residualZ * relax;
		}
	}
}

/** How squarely a head-local direction faces the camera in a reference view. */
export function headFacingScore(
	basis: HeadBasis,
	dirX: number,
	dirY: number,
	dirZ: number
): number {
	const localX = dirX / Math.max(1e-6, basis.radiusRight);
	const localY = dirY / Math.max(1e-6, basis.radiusUp);
	const localZ = dirZ / Math.max(1e-6, basis.radiusForward);
	const normalLength = Math.hypot(localX, localY, localZ);
	if (!(normalLength > 1e-9)) return 0;
	return (localX * basis.rightZ + localY * basis.upZ + localZ * basis.forwardZ) / normalLength;
}

/**
 * Sweep the skull band from the tracked face rim to the back of the fitted head.
 *
 * Writes into the merged `positions` buffer starting at the seam vertices. UVs are static
 * and never updated here.
 */
export function updateSkullSurface(positions: Float32Array, basis: HeadBasis): void {
	const band = new Float32Array(SKULL_VERTEX_COUNT * 3);
	writeSkullBand(positions, basis, band);
	for (let vertex = 0; vertex < SKULL_VERTEX_COUNT; vertex += 1) {
		const target = (FACE_VERTEX_COUNT + vertex) * 3;
		const source = vertex * 3;
		positions[target] = band[source];
		positions[target + 1] = band[source + 1];
		positions[target + 2] = band[source + 2];
	}
}
