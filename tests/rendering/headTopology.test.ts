import { describe, expect, it } from 'vitest';
import { FACE_INDICES, FACE_UVS, FACE_VERTEX_COUNT } from '../../src/lib/rendering/faceTopology';
import { createHeadBasis, type HeadBasis } from '../../src/lib/rendering/headAlignment';
import {
	FACE_INDEX_COUNT,
	FACE_OVAL_RING,
	HEAD_INDICES,
	HEAD_UVS,
	HEAD_VERTEX_COUNT,
	SKULL_INDEX_COUNT,
	SKULL_RING_COUNT,
	SKULL_RING_LENGTH,
	SKULL_RING_STRIDE,
	SKULL_SEGMENTS_PER_EDGE,
	SKULL_VERTEX_COUNT,
	skullBandUv,
	updateSkullSurface
} from '../../src/lib/rendering/headTopology';

function uprightBasis(): HeadBasis {
	const basis = createHeadBasis();
	basis.radiusRight = 1;
	basis.radiusUp = 1.2;
	basis.radiusForward = 1;
	return basis;
}

/** Rim landmarks laid out as a circle on the front of the fitted ellipsoid. */
function rimPositions(basis: HeadBasis): Float32Array {
	const positions = new Float32Array(HEAD_VERTEX_COUNT * 3);
	FACE_OVAL_RING.forEach((vertex, position) => {
		const angle = (position / FACE_OVAL_RING.length) * Math.PI * 2;
		const offset = vertex * 3;
		positions[offset] = basis.radiusRight * 0.7 * Math.cos(angle);
		positions[offset + 1] = basis.radiusUp * 0.7 * Math.sin(angle);
		positions[offset + 2] = basis.radiusForward * 0.6;
	});
	return positions;
}

const SEAM_START = FACE_VERTEX_COUNT;

describe('head topology', () => {
	it('keeps the original mask triangles at the head of the merged index buffer', () => {
		expect(HEAD_INDICES.length).toBe(FACE_INDEX_COUNT + SKULL_INDEX_COUNT);
		expect(Array.from(HEAD_INDICES.subarray(0, FACE_INDEX_COUNT))).toEqual(
			Array.from(FACE_INDICES)
		);
		expect(HEAD_VERTEX_COUNT).toBe(FACE_VERTEX_COUNT + SKULL_VERTEX_COUNT);
		expect(SKULL_RING_LENGTH).toBe(FACE_OVAL_RING.length * SKULL_SEGMENTS_PER_EDGE);
		expect(SKULL_RING_STRIDE).toBe(SKULL_RING_LENGTH + 1);
		expect(SKULL_VERTEX_COUNT).toBe((SKULL_RING_COUNT + 1) * SKULL_RING_STRIDE);
		expect(HEAD_UVS.length).toBe(HEAD_VERTEX_COUNT * 2);
	});

	it('leaves the canonical face UVs untouched', () => {
		expect(Array.from(HEAD_UVS.subarray(0, FACE_VERTEX_COUNT * 2))).toEqual(Array.from(FACE_UVS));
	});

	it('maps the skull band to a static strip by ring and rim position', () => {
		for (let ring = 0; ring <= SKULL_RING_COUNT; ring += 1) {
			for (let position = 0; position < SKULL_RING_STRIDE; position += 1) {
				const { u, v } = skullBandUv(ring, position);
				expect(u).toBeCloseTo(position / SKULL_RING_LENGTH, 6);
				expect(v).toBeCloseTo(ring / SKULL_RING_COUNT, 6);
			}
		}

		const seam = SEAM_START;
		expect(HEAD_UVS[seam * 2]).toBe(0);
		expect(HEAD_UVS[seam * 2 + 1]).toBe(0);
		const rimUv = [FACE_UVS[FACE_OVAL_RING[0] * 2], FACE_UVS[FACE_OVAL_RING[0] * 2 + 1]];
		const seamUv = [HEAD_UVS[seam * 2], HEAD_UVS[seam * 2 + 1]];
		expect(seamUv).not.toEqual(rimUv);
	});

	it('walks every quad forward across the strip instead of wrapping through it', () => {
		for (let offset = FACE_INDEX_COUNT; offset < HEAD_INDICES.length; offset += 3) {
			const us = [0, 1, 2].map((corner) => HEAD_UVS[HEAD_INDICES[offset + corner] * 2]);
			expect(Math.max(...us) - Math.min(...us)).toBeLessThan(0.5);
		}
	});

	it('closes each ring on a duplicate vertex that carries the far edge of the strip', () => {
		const basis = uprightBasis();
		const positions = rimPositions(basis);

		updateSkullSurface(positions, basis);

		for (let ring = 0; ring <= SKULL_RING_COUNT; ring += 1) {
			const first = (SEAM_START + ring * SKULL_RING_STRIDE) * 3;
			const duplicate = first + SKULL_RING_LENGTH * 3;
			for (let axis = 0; axis < 3; axis += 1) {
				expect(positions[duplicate + axis]).toBeCloseTo(positions[first + axis], 5);
			}
			expect(HEAD_UVS[(SEAM_START + ring * SKULL_RING_STRIDE) * 2]).toBe(0);
			expect(HEAD_UVS[(SEAM_START + ring * SKULL_RING_STRIDE + SKULL_RING_LENGTH) * 2]).toBe(1);
		}
	});

	it('references every skull vertex and stays inside the merged vertex range', () => {
		const used = new Set(HEAD_INDICES);
		for (let vertex = FACE_VERTEX_COUNT; vertex < HEAD_VERTEX_COUNT; vertex += 1) {
			expect(used.has(vertex)).toBe(true);
		}
		expect(Math.max(...HEAD_INDICES)).toBe(HEAD_VERTEX_COUNT - 1);
	});

	it('lays the seam ring exactly along the tracked face rim', () => {
		const basis = uprightBasis();
		const positions = rimPositions(basis);
		positions[FACE_OVAL_RING[0] * 3 + 1] += 0.3;

		updateSkullSurface(positions, basis);

		for (let sample = 0; sample < SKULL_RING_LENGTH; sample += 1) {
			const edge = Math.floor(sample / SKULL_SEGMENTS_PER_EDGE);
			const blend = (sample % SKULL_SEGMENTS_PER_EDGE) / SKULL_SEGMENTS_PER_EDGE;
			const start = FACE_OVAL_RING[edge] * 3;
			const end = FACE_OVAL_RING[(edge + 1) % FACE_OVAL_RING.length] * 3;
			const seam = (SEAM_START + sample) * 3;

			for (let axis = 0; axis < 3; axis += 1) {
				const expected =
					positions[start + axis] + (positions[end + axis] - positions[start + axis]) * blend;
				expect(positions[seam + axis]).toBeCloseTo(expected, 5);
			}
		}
	});

	it('flares past the rim so ears and hair end up inside the mask', () => {
		const basis = uprightBasis();
		const positions = rimPositions(basis);

		updateSkullSurface(positions, basis);

		let widest = 0;
		for (let vertex = FACE_VERTEX_COUNT; vertex < HEAD_VERTEX_COUNT; vertex += 1) {
			widest = Math.max(widest, Math.abs(positions[vertex * 3]));
		}
		expect(widest).toBeGreaterThan(basis.radiusRight * 0.9);
	});

	it('sweeps each band further back than the one before it', () => {
		const basis = uprightBasis();
		const positions = rimPositions(basis);

		updateSkullSurface(positions, basis);

		for (let sample = 0; sample < SKULL_RING_LENGTH; sample += 1) {
			for (let ring = 0; ring < SKULL_RING_COUNT; ring += 1) {
				const near = (SEAM_START + ring * SKULL_RING_STRIDE + sample) * 3;
				const far = near + SKULL_RING_STRIDE * 3;
				expect(positions[far + 2]).toBeLessThan(positions[near + 2]);
			}
		}
	});

	it('never pushes a band outside the fitted head', () => {
		const basis = uprightBasis();
		const positions = rimPositions(basis);

		updateSkullSurface(positions, basis);

		for (let vertex = SEAM_START; vertex < HEAD_VERTEX_COUNT; vertex += 1) {
			const offset = vertex * 3;
			const normalized = Math.hypot(
				positions[offset] / basis.radiusRight,
				positions[offset + 1] / basis.radiusUp,
				positions[offset + 2] / basis.radiusForward
			);
			expect(normalized).toBeLessThan(1.2);
		}
	});

	it('converges the last ring onto the back pole', () => {
		const basis = uprightBasis();
		basis.centerZ = -0.5;
		const positions = rimPositions(basis);

		updateSkullSurface(positions, basis);

		// Every position collapses onto one point, so the bottom row of the strip carries no
		// sampled detail. The bake has to fill it by carrying the nape down rather than by
		// warping references into triangles that have no area.
		const backStart = SEAM_START + SKULL_RING_COUNT * SKULL_RING_STRIDE;
		const pole = backStart * 3;
		for (let sample = 1; sample < SKULL_RING_LENGTH; sample += 1) {
			const offset = (backStart + sample) * 3;
			for (let axis = 0; axis < 3; axis += 1) {
				expect(positions[offset + axis]).toBeCloseTo(positions[pole + axis], 5);
			}
		}
		expect(positions[pole + 2]).toBeLessThan(basis.centerZ);
	});
});
