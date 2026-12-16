import { describe, expect, it } from 'vitest';
import { sideViewShare } from '../../src/lib/character-processing/characterProcessor';
import { FACE_UVS } from '../../src/lib/rendering/faceTopology';

/** Atlas u spanned by a set of landmarks. */
function uRange(vertices: readonly number[]): [number, number] {
	const us = vertices.map((vertex) => FACE_UVS[vertex * 2]);
	return [Math.min(...us), Math.max(...us)];
}

const RIGHT_EYE = [33, 133, 159, 145, 160, 158, 153, 144];
const LEFT_EYE = [362, 263, 386, 374, 387, 385, 380, 373];
const RIGHT_TEMPLE = [127, 234, 93, 132, 162, 21];
const LEFT_TEMPLE = [356, 454, 323, 361, 389, 251];

/** Largest share a turned view takes anywhere across a region. */
function peakShare(vertices: readonly number[], mirrored: boolean): number {
	const [min, max] = uRange(vertices);
	let peak = 0;
	for (let step = 0; step <= 20; step += 1) {
		peak = Math.max(peak, sideViewShare(min + ((max - min) * step) / 20, mirrored));
	}
	return peak;
}

describe('how much of the face atlas a turned view may claim', () => {
	// A profile used to paint the temples at 85% and the eye region at 36%. At that yaw the
	// eye is only a few percent of the image from the temple, so a small landmark error put
	// a second eye on each temple.
	it('leaves the eyes to the frontal photo', () => {
		expect(peakShare(RIGHT_EYE, false)).toBeLessThan(0.02);
		expect(peakShare(LEFT_EYE, true)).toBeLessThan(0.02);
	});

	it('still takes over the temples, which the frontal photo only sees edge on', () => {
		expect(peakShare(RIGHT_TEMPLE, false)).toBeGreaterThan(0.6);
		expect(peakShare(LEFT_TEMPLE, true)).toBeGreaterThan(0.6);
	});

	it('never lets a turned view own a triangle outright', () => {
		for (let step = 0; step <= 100; step += 1) {
			expect(sideViewShare(step / 100, false)).toBeLessThan(1);
			expect(sideViewShare(step / 100, true)).toBeLessThan(1);
		}
	});

	it('keeps the two views off each other, so the nose is purely frontal', () => {
		expect(sideViewShare(0.5, false)).toBe(0);
		expect(sideViewShare(0.5, true)).toBe(0);
	});
});
