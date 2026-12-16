import { describe, expect, it } from 'vitest';
import { FACE_INDICES, FACE_VERTEX_COUNT } from '../../src/lib/rendering/faceTopology';
import {
	INNER_LIP_RING,
	MOUTH_INDICES,
	MOUTH_RING_COUNT,
	MOUTH_RING_LENGTH,
	MOUTH_SEGMENTS_PER_EDGE,
	MOUTH_UVS,
	MOUTH_VERTEX_COUNT,
	updateMouthCavity
} from '../../src/lib/rendering/mouthTopology';

const THROAT = MOUTH_VERTEX_COUNT - 1;

/** An upright face whose lip ring is an ellipse on the z = 0 plane. */
function openMouthFace(halfWidth = 0.5, halfHeight = 0.22): Float32Array {
	const face = new Float32Array(FACE_VERTEX_COUNT * 3);
	INNER_LIP_RING.forEach((landmark, index) => {
		const angle = (index / INNER_LIP_RING.length) * Math.PI * 2;
		face[landmark * 3] = Math.sin(angle) * halfWidth;
		face[landmark * 3 + 1] = -Math.cos(angle) * halfHeight;
		face[landmark * 3 + 2] = 0;
	});
	return face;
}

describe('mouth topology', () => {
	it('matches the hole the face mesh actually leaves open', () => {
		const border = new Map<string, number>();
		for (let offset = 0; offset < FACE_INDICES.length; offset += 3) {
			const triangle = [FACE_INDICES[offset], FACE_INDICES[offset + 1], FACE_INDICES[offset + 2]];
			for (let corner = 0; corner < 3; corner += 1) {
				const a = triangle[corner];
				const b = triangle[(corner + 1) % 3];
				const key = a < b ? `${a},${b}` : `${b},${a}`;
				border.set(key, (border.get(key) ?? 0) + 1);
			}
		}

		const lipEdges = new Set<string>();
		for (let index = 0; index < INNER_LIP_RING.length; index += 1) {
			const a = INNER_LIP_RING[index];
			const b = INNER_LIP_RING[(index + 1) % INNER_LIP_RING.length];
			lipEdges.add(a < b ? `${a},${b}` : `${b},${a}`);
		}

		for (const edge of lipEdges) expect(border.get(edge)).toBe(1);
		expect(lipEdges.size).toBe(INNER_LIP_RING.length);
	});

	it('references every cavity vertex and stays inside the buffer', () => {
		expect(MOUTH_RING_LENGTH).toBe(INNER_LIP_RING.length * MOUTH_SEGMENTS_PER_EDGE);
		expect(MOUTH_VERTEX_COUNT).toBe(MOUTH_RING_COUNT * MOUTH_RING_LENGTH + 1);

		const used = new Set<number>();
		for (const index of MOUTH_INDICES) {
			expect(index).toBeLessThan(MOUTH_VERTEX_COUNT);
			used.add(index);
		}
		expect(used.size).toBe(MOUTH_VERTEX_COUNT);
		expect(MOUTH_INDICES.length % 3).toBe(0);
	});

	it('keeps every cavity UV inside the mouth atlas', () => {
		expect(MOUTH_UVS.length).toBe(MOUTH_VERTEX_COUNT * 2);
		for (const value of MOUTH_UVS) {
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThanOrEqual(1);
		}
	});

	it('seals the hole by pinning its rim to the lip boundary', () => {
		const face = openMouthFace();
		const positions = new Float32Array(MOUTH_VERTEX_COUNT * 3);

		updateMouthCavity(face, 0.4, positions);

		for (let sample = 0; sample < MOUTH_RING_LENGTH; sample += 1) {
			const edge = Math.floor(sample / MOUTH_SEGMENTS_PER_EDGE);
			const blend = (sample % MOUTH_SEGMENTS_PER_EDGE) / MOUTH_SEGMENTS_PER_EDGE;
			const start = INNER_LIP_RING[edge] * 3;
			const end = INNER_LIP_RING[(edge + 1) % INNER_LIP_RING.length] * 3;

			for (let axis = 0; axis < 3; axis += 1) {
				const expected = face[start + axis] + (face[end + axis] - face[start + axis]) * blend;
				expect(positions[sample * 3 + axis]).toBeCloseTo(expected, 5);
			}
		}
	});

	it('sinks each band further from the camera than the one before it', () => {
		const face = openMouthFace();
		const positions = new Float32Array(MOUTH_VERTEX_COUNT * 3);

		updateMouthCavity(face, 0.4, positions);

		for (let sample = 0; sample < MOUTH_RING_LENGTH; sample += 1) {
			for (let ring = 0; ring + 1 < MOUTH_RING_COUNT; ring += 1) {
				const near = (ring * MOUTH_RING_LENGTH + sample) * 3;
				const far = near + MOUTH_RING_LENGTH * 3;
				expect(positions[far + 2]).toBeLessThan(positions[near + 2]);
			}
		}
		expect(positions[THROAT * 3 + 2]).toBeCloseTo(-0.4, 5);
	});

	it('closes a mouth that is barely parted into a flat cavity', () => {
		const face = openMouthFace(0.5, 0.001);
		const positions = new Float32Array(MOUTH_VERTEX_COUNT * 3);

		updateMouthCavity(face, 0, positions);

		for (let vertex = 0; vertex < MOUTH_VERTEX_COUNT; vertex += 1) {
			expect(positions[vertex * 3 + 2]).toBeCloseTo(0, 6);
		}
	});

	it('follows the mouth when the head turns instead of always sinking towards -Z', () => {
		const face = openMouthFace();
		// Yaw the lip ring 45 degrees; the cavity should sink along the rotated normal.
		for (const landmark of INNER_LIP_RING) {
			const offset = landmark * 3;
			const x = face[offset];
			const z = face[offset + 2];
			face[offset] = x * Math.SQRT1_2 + z * Math.SQRT1_2;
			face[offset + 2] = -x * Math.SQRT1_2 + z * Math.SQRT1_2;
		}
		const positions = new Float32Array(MOUTH_VERTEX_COUNT * 3);

		updateMouthCavity(face, 1, positions);

		expect(positions[THROAT * 3]).toBeCloseTo(-Math.SQRT1_2, 5);
		expect(positions[THROAT * 3 + 2]).toBeCloseTo(-Math.SQRT1_2, 5);
	});
});
