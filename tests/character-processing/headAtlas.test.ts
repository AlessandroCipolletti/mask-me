import { describe, expect, it } from 'vitest';
import {
	bandTriangleFacing,
	chooseBandViews,
	extendUncoveredRows,
	removeStudioBackground
} from '../../src/lib/character-processing/headAtlas';
import { FACE_VERTEX_COUNT } from '../../src/lib/rendering/faceTopology';
import { computeHeadBasis, createHeadBasis } from '../../src/lib/rendering/headAlignment';
import {
	FACE_OVAL_RING,
	SKULL_INDICES,
	SKULL_RING_COUNT,
	SKULL_RING_STRIDE,
	SKULL_VERTEX_COUNT,
	writeSkullBand
} from '../../src/lib/rendering/headTopology';

const SIZE = 40;

function image(
	background: [number, number, number],
	corners?: Array<[number, number, number]>
): Uint8ClampedArray {
	const data = new Uint8ClampedArray(SIZE * SIZE * 4);
	for (let index = 0; index < SIZE * SIZE; index += 1) {
		data[index * 4] = background[0];
		data[index * 4 + 1] = background[1];
		data[index * 4 + 2] = background[2];
		data[index * 4 + 3] = 255;
	}
	corners?.forEach((colour, position) => {
		const originX = position % 2 ? SIZE - 10 : 0;
		const originY = position < 2 ? 0 : SIZE - 10;
		for (let y = originY; y < originY + 10; y += 1) {
			for (let x = originX; x < originX + 10; x += 1) {
				const offset = (y * SIZE + x) * 4;
				data[offset] = colour[0];
				data[offset + 1] = colour[1];
				data[offset + 2] = colour[2];
			}
		}
	});
	return data;
}

function paintSubject(data: Uint8ClampedArray): void {
	for (let y = 14; y < 26; y += 1) {
		for (let x = 14; x < 26; x += 1) {
			const offset = (y * SIZE + x) * 4;
			data[offset] = 220;
			data[offset + 1] = 40;
			data[offset + 2] = 30;
		}
	}
}

function alphaAt(data: Uint8ClampedArray, x: number, y: number): number {
	return data[(y * SIZE + x) * 4 + 3];
}

function colourAt(data: Uint8ClampedArray, x: number, y: number): [number, number, number] {
	const offset = (y * SIZE + x) * 4;
	return [data[offset], data[offset + 1], data[offset + 2]];
}

describe('studio background removal', () => {
	it('clears the flat backdrop and keeps the subject', () => {
		const data = image([200, 200, 204]);
		paintSubject(data);

		removeStudioBackground(data, SIZE, SIZE);

		expect(alphaAt(data, 0, 0)).toBe(0);
		expect(alphaAt(data, SIZE - 1, SIZE - 1)).toBe(0);
		expect(alphaAt(data, 20, 20)).toBe(255);
	});

	it('erodes the matte so the halo around the subject is never sampled', () => {
		const data = image([200, 200, 204]);
		paintSubject(data);

		removeStudioBackground(data, SIZE, SIZE);

		expect(alphaAt(data, 14, 20)).toBe(0);
		expect(alphaAt(data, 16, 20)).toBe(255);
	});

	it('grows the subject colour into the cut-out so no backdrop fringe survives', () => {
		const data = image([200, 200, 204]);
		paintSubject(data);

		removeStudioBackground(data, SIZE, SIZE);

		expect(alphaAt(data, 13, 20)).toBe(0);
		expect(colourAt(data, 13, 20)).toEqual([220, 40, 30]);
		expect(colourAt(data, 12, 20)).toEqual([220, 40, 30]);
		expect(colourAt(data, 0, 0)).toEqual([200, 200, 204]);
	});

	it('leaves busy references untouched rather than cutting into the character', () => {
		const data = image(
			[200, 200, 204],
			[
				[10, 10, 10],
				[240, 30, 30],
				[20, 200, 60],
				[30, 40, 250]
			]
		);
		paintSubject(data);

		removeStudioBackground(data, SIZE, SIZE);

		for (let index = 0; index < SIZE * SIZE; index += 1) {
			expect(data[index * 4 + 3]).toBe(255);
		}
	});
});

/** A face oval laid out on the front of a head, turned `yawDegrees` away from the camera. */
function turnedHeadBand(yawDegrees: number): Float32Array {
	const yaw = (yawDegrees * Math.PI) / 180;
	const cos = Math.cos(yaw);
	const sin = Math.sin(yaw);
	const positions = new Float32Array(FACE_VERTEX_COUNT * 3);

	FACE_OVAL_RING.forEach((vertex, position) => {
		const angle = Math.PI / 2 - (position / FACE_OVAL_RING.length) * Math.PI * 2;
		const x = 0.7 * Math.cos(angle);
		const y = 0.9 * Math.sin(angle);
		const z = 0.6;
		positions[vertex * 3] = x * cos + z * sin;
		positions[vertex * 3 + 1] = y;
		positions[vertex * 3 + 2] = -x * sin + z * cos;
	});

	const basis = createHeadBasis();
	if (!computeHeadBasis(positions, basis)) throw new Error('the synthetic rim has no basis');
	const band = new Float32Array(SKULL_VERTEX_COUNT * 3);
	writeSkullBand(positions, basis, band);
	return band;
}

/** Triangles per ring that face the camera in a band, using the bake's own cutoff. */
function visiblePerRing(band: Float32Array): number[] {
	const perRing = new Array(SKULL_RING_COUNT).fill(0);
	for (let offset = 0; offset < SKULL_INDICES.length; offset += 3) {
		const a = SKULL_INDICES[offset] - FACE_VERTEX_COUNT;
		const facing = bandTriangleFacing(
			band,
			a,
			SKULL_INDICES[offset + 1] - FACE_VERTEX_COUNT,
			SKULL_INDICES[offset + 2] - FACE_VERTEX_COUNT
		);
		if (facing > 0.12) perRing[(a / SKULL_RING_STRIDE) | 0] += 1;
	}
	return perRing;
}

describe('choosing which reference sees a band triangle', () => {
	it('scores the seam ring as visible when the head faces the camera', () => {
		expect(visiblePerRing(turnedHeadBand(0))[0]).toBeGreaterThan(0);
	});

	it('hides the bands behind the ears from a front reference', () => {
		const front = visiblePerRing(turnedHeadBand(0));
		for (let ring = 3; ring < SKULL_RING_COUNT; ring += 1) {
			expect(front[ring]).toBe(0);
		}
	});

	// The score used to come from the head basis, which turns with the head, so every
	// reference scored identically and the profiles painted the front of the skull.
	it('opens up the bands behind the ears once the head turns', () => {
		const front = visiblePerRing(turnedHeadBand(0));
		const profile = visiblePerRing(turnedHeadBand(75));

		expect(profile[5]).toBeGreaterThan(0);
		expect(profile).not.toEqual(front);
	});

	it('gives a degenerate triangle no claim on the atlas', () => {
		const collapsed = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
		expect(bandTriangleFacing(collapsed, 0, 1, 2)).toBe(0);
	});
});

describe('ranking the references that can see a band triangle', () => {
	function candidate(yawDegrees: number, priority: number, supplementary = false) {
		return { priority, supplementary, band3d: turnedHeadBand(yawDegrees) };
	}

	/** A triangle on the side of the head, which a turned view sees and the front does not. */
	const SIDE_TRIANGLE = (() => {
		const profile = turnedHeadBand(75);
		for (let offset = 0; offset < SKULL_INDICES.length; offset += 3) {
			const a = SKULL_INDICES[offset] - FACE_VERTEX_COUNT;
			const b = SKULL_INDICES[offset + 1] - FACE_VERTEX_COUNT;
			const c = SKULL_INDICES[offset + 2] - FACE_VERTEX_COUNT;
			if ((a / SKULL_RING_STRIDE) | 0) {
				if (bandTriangleFacing(profile, a, b, c) > 0.5) return [a, b, c] as const;
			}
		}
		throw new Error('no side triangle found');
	})();

	it('returns nothing when no reference faces the triangle', () => {
		const away = [candidate(180, 1)];
		expect(chooseBandViews(away, [], ...SIDE_TRIANGLE)).toBeNull();
	});

	// The steep views see almost every triangle at some angle, so ranking them alongside the
	// rest let them outbid steadier photographs and take the whole skull.
	it('keeps a supplementary view out of anything a primary view can see', () => {
		const primary = [candidate(75, 0.8)];
		const supplementary = [candidate(80, 10, true)];

		const chosen = chooseBandViews(primary, supplementary, ...SIDE_TRIANGLE);

		expect(chosen?.best).toBe(primary[0]);
		expect(chosen?.runnerUp).toBeNull();
	});

	it('falls back to a supplementary view rather than leaving a hole', () => {
		const supplementary = [candidate(75, 0.65, true)];

		const chosen = chooseBandViews([], supplementary, ...SIDE_TRIANGLE);

		expect(chosen?.best).toBe(supplementary[0]);
	});

	it('caps the runner-up so one reference always carries the detail', () => {
		const primary = [candidate(75, 0.8), candidate(75, 0.8)];

		const chosen = chooseBandViews(primary, [], ...SIDE_TRIANGLE);

		expect(chosen?.runnerUp).toBe(primary[1]);
		expect(chosen?.share).toBeLessThanOrEqual(0.35);
	});
});

describe('filling the rows no reference photographed', () => {
	const WIDTH = 2;
	const HEIGHT = 4;

	function strip(): { pixels: Uint8ClampedArray; covered: Uint8ClampedArray } {
		const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
		const covered = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
		return { pixels, covered };
	}

	function write(
		buffer: Uint8ClampedArray,
		x: number,
		y: number,
		rgba: [number, number, number, number]
	): void {
		buffer.set(rgba, (y * WIDTH + x) * 4);
	}

	function read(buffer: Uint8ClampedArray, x: number, y: number): number[] {
		const offset = (y * WIDTH + x) * 4;
		return Array.from(buffer.subarray(offset, offset + 4));
	}

	it('carries the last sampled row down over the back of the head', () => {
		const { pixels, covered } = strip();
		for (let x = 0; x < WIDTH; x += 1) {
			for (let y = 0; y < 2; y += 1) {
				write(covered, x, y, [255, 255, 255, 255]);
				write(pixels, x, y, [30, 60 + y, 90, 255]);
			}
		}

		extendUncoveredRows(pixels, covered, WIDTH, HEIGHT);

		expect(read(pixels, 0, 2)).toEqual([30, 61, 90, 255]);
		expect(read(pixels, 0, 3)).toEqual([30, 61, 90, 255]);
	});

	it('keeps a texel the character does not reach transparent', () => {
		const { pixels, covered } = strip();
		for (let y = 0; y < HEIGHT; y += 1) {
			write(covered, 0, y, [255, 255, 255, 255]);
		}
		write(pixels, 0, 0, [10, 20, 30, 255]);

		extendUncoveredRows(pixels, covered, WIDTH, HEIGHT);

		expect(read(pixels, 0, 1)).toEqual([0, 0, 0, 0]);
	});

	it('leaves a column no reference ever reached alone', () => {
		const { pixels, covered } = strip();

		extendUncoveredRows(pixels, covered, WIDTH, HEIGHT);

		expect(read(pixels, 1, 3)).toEqual([0, 0, 0, 0]);
	});
});
