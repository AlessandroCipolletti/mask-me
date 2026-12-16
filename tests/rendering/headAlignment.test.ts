import { describe, expect, it } from 'vitest';
import {
	computeHeadBasis,
	createHeadBasis,
	headSurfaceNormal,
	headSurfacePoint,
	HEAD_ANCHORS,
	HEAD_HALF_BREADTH,
	HEAD_HALF_HEIGHT
} from '../../src/lib/rendering/headAlignment';

function anchoredPositions(
	anchors: Partial<Record<keyof typeof HEAD_ANCHORS, [number, number, number]>>
): Float32Array {
	const positions = new Float32Array(468 * 3);
	for (const [name, point] of Object.entries(anchors)) {
		const index = HEAD_ANCHORS[name as keyof typeof HEAD_ANCHORS] * 3;
		positions[index] = point[0];
		positions[index + 1] = point[1];
		positions[index + 2] = point[2];
	}
	return positions;
}

describe('head alignment', () => {
	it('anchors the fitted ellipsoid to the tracked face', () => {
		const basis = createHeadBasis();
		const positions = anchoredPositions({
			left: [-1, 0, 0],
			right: [1, 0, 0],
			forehead: [0, 1, 0],
			chin: [0, -1, 0]
		});

		expect(computeHeadBasis(positions, basis)).toBe(true);

		const foreheadToChin = 2;
		expect(basis.centerY - basis.radiusUp).toBeCloseTo(-1);
		expect(basis.centerY + basis.radiusUp).toBeCloseTo(-1 + 2 * HEAD_HALF_HEIGHT * foreheadToChin);
		expect(basis.centerZ).toBeLessThan(0);
	});

	it('reaches past the tracked face so ears and hair fall inside the volume', () => {
		const basis = createHeadBasis();
		const positions = anchoredPositions({
			left: [-1, 0, 0],
			right: [1, 0, 0],
			forehead: [0, 1, 0],
			chin: [0, -1, 0]
		});

		expect(computeHeadBasis(positions, basis)).toBe(true);

		expect(basis.radiusRight).toBeGreaterThan(1.2);
		expect(basis.radiusForward).toBeGreaterThan(1.2);
		expect(HEAD_HALF_BREADTH).toBeGreaterThan(0.6);
	});

	it('raises a crown that clears the skull without ballooning over it', () => {
		const basis = createHeadBasis();
		const positions = anchoredPositions({
			left: [-1, 0, 0],
			right: [1, 0, 0],
			forehead: [0, 1, 0],
			chin: [0, -1, 0]
		});

		expect(computeHeadBasis(positions, basis)).toBe(true);

		const foreheadToChin = 2;
		const crown = (basis.centerY + basis.radiusUp - 1) / foreheadToChin;
		expect(crown).toBeGreaterThan(0.2);
		expect(crown).toBeLessThan(0.4);
	});

	it('rotates the fitted head with the tracked face', () => {
		const basis = createHeadBasis();
		const positions = anchoredPositions({
			left: [0, 0, -1],
			right: [0, 0, 1],
			forehead: [0, 1, 0],
			chin: [0, -1, 0]
		});

		expect(computeHeadBasis(positions, basis)).toBe(true);
		expect(Math.abs(basis.rightZ)).toBeGreaterThan(0.9);
	});

	it('rejects degenerate frames instead of returning a nonsense basis', () => {
		const basis = createHeadBasis();
		const positions = anchoredPositions({
			left: [0, 0, 0],
			right: [0, 0, 0],
			forehead: [0, 0, 0],
			chin: [0, 0, 0]
		});

		expect(computeHeadBasis(positions, basis)).toBe(false);
	});

	it('points surface normals outwards from the fitted ellipsoid', () => {
		const basis = createHeadBasis();
		basis.radiusRight = 2;
		basis.radiusUp = 3;
		basis.radiusForward = 1;
		basis.centerZ = -5;

		const point = { x: 0, y: 0, z: 0 };
		const normal = { x: 0, y: 0, z: 0 };
		headSurfacePoint(basis, 0, 0, 1, point);
		headSurfaceNormal(basis, 0, 0, 1, normal);

		expect(normal.z).toBeGreaterThan(0.9);
	});
});
