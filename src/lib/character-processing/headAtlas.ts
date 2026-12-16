import { FACE_VERTEX_COUNT } from '$lib/rendering/faceTopology';
import { computeHeadBasis, createHeadBasis } from '$lib/rendering/headAlignment';
import {
	SKULL_INDICES,
	SKULL_RING_COUNT,
	SKULL_RING_STRIDE,
	SKULL_VERTEX_COUNT,
	skullBandUv,
	writeSkullBand
} from '$lib/rendering/headTopology';
import { canvasToPng, drawWarpedTriangle } from './triangleWarp';
import type { DetectedReference, ReferencePose } from './types';

/** Horizontal resolution of the head strip; one texel per resampled rim sample. */
export const HEAD_ATLAS_WIDTH = 2048;

/** Vertical resolution: one row per band from the seam to the back. */
export const HEAD_ATLAS_HEIGHT = (SKULL_RING_COUNT + 1) * 48;

/** Legacy square size kept for manifests that still read a single dimension. */
export const HEAD_ATLAS_SIZE = HEAD_ATLAS_WIDTH;

const SAMPLE_WIDTH = 2048;

/**
 * How far each pose can be trusted, not how much of the head it should own.
 *
 * Which reference sees a triangle is already settled by its facing, so this only breaks
 * ties — and the tie-breaker has to be landmark reliability, which falls off with yaw.
 * Ranking the steep views highest instead hands them the whole skull: they see almost
 * every band triangle at some angle, so they outbid the frontal photo even on the
 * forehead, and the head ends up built from the two shots MediaPipe reads worst.
 */
const POSE_PRIORITY: Record<ReferencePose, number> = {
	'front-neutral': 1,
	'left-neutral': 0.95,
	'right-neutral': 0.95,
	'front-crown': 0.9,
	'left-profile': 0.8,
	'right-profile': 0.8,
	'left-deep-profile': 0.65,
	'right-deep-profile': 0.65,
	'front-open': 0.5,
	'right-open': 0.5,
	'front-wide-open': 0.45
};

/** Below this the triangle is edge-on to the camera and only smears the silhouette. */
const MIN_FACING = 0.12;

/** How much of a triangle the second-best view may claim, to soften view boundaries. */
const BLEND_CEILING = 0.35;

type Point = readonly [number, number];

/**
 * Poses held back as a fallback tier.
 *
 * At this yaw most of the face is occluded, so MediaPipe is reconstructing the landmarks
 * the band is pinned to rather than seeing them — often it refuses outright, which is why
 * these are optional in the first place. They reach further round the skull than anything
 * else, so they are worth keeping, but only where no steadier view can see at all.
 */
const SUPPLEMENTARY_POSES = new Set<ReferencePose>(['left-deep-profile', 'right-deep-profile']);

/** Everything choosing a view needs; the pixels are irrelevant to the decision. */
export interface BandViewCandidate {
	priority: number;
	supplementary: boolean;
	band3d: Float32Array;
}

interface PreparedBandView extends BandViewCandidate {
	/** Scaled, matted image — coordinates in `imageBand` match this canvas exactly. */
	source: OffscreenCanvas | HTMLCanvasElement;
	imageBand: Float32Array;
}

function createCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
	if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

function context2d(canvas: OffscreenCanvas | HTMLCanvasElement) {
	const context = canvas.getContext('2d', { willReadFrequently: true }) as
		| CanvasRenderingContext2D
		| OffscreenCanvasRenderingContext2D
		| null;
	if (!context) throw new Error('Canvas 2D is unavailable.');
	return context;
}

function sampleCorner(
	data: Uint8ClampedArray,
	width: number,
	originX: number,
	originY: number
): [number, number, number] {
	let red = 0;
	let green = 0;
	let blue = 0;
	let count = 0;
	for (let y = originY; y < originY + 10; y += 1) {
		for (let x = originX; x < originX + 10; x += 1) {
			const offset = (y * width + x) * 4;
			red += data[offset];
			green += data[offset + 1];
			blue += data[offset + 2];
			count += 1;
		}
	}
	return [red / count, green / count, blue / count];
}

export function removeStudioBackground(
	data: Uint8ClampedArray,
	width: number,
	height: number
): void {
	const corners = [
		sampleCorner(data, width, 0, 0),
		sampleCorner(data, width, width - 10, 0),
		sampleCorner(data, width, 0, height - 10),
		sampleCorner(data, width, width - 10, height - 10)
	];
	const background: [number, number, number] = [
		corners.reduce((sum, color) => sum + color[0], 0) / 4,
		corners.reduce((sum, color) => sum + color[1], 0) / 4,
		corners.reduce((sum, color) => sum + color[2], 0) / 4
	];
	const spread = corners.reduce((max, color) => {
		const distance = Math.hypot(
			color[0] - background[0],
			color[1] - background[1],
			color[2] - background[2]
		);
		return Math.max(max, distance);
	}, 0);
	if (spread > 48) return;

	const threshold = 42;
	const state = new Uint8Array(width * height);
	const stack = new Int32Array(width * height);
	let top = 0;

	const visit = (index: number) => {
		if (state[index]) return;
		const offset = index * 4;
		const distance = Math.hypot(
			data[offset] - background[0],
			data[offset + 1] - background[1],
			data[offset + 2] - background[2]
		);
		if (distance > threshold) return;
		state[index] = 1;
		stack[top++] = index;
	};

	visit(0);
	visit(width - 1);
	visit((height - 1) * width);
	visit(height * width - 1);

	while (top > 0) {
		const index = stack[--top];
		data[index * 4 + 3] = 0;
		const x = index % width;
		const y = (index - x) / width;
		if (x > 0) visit(index - 1);
		if (x + 1 < width) visit(index + 1);
		if (y > 0) visit(index - width);
		if (y + 1 < height) visit(index + width);
	}

	const eroded = new Uint8Array(width * height);
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const index = y * width + x;
			if (data[index * 4 + 3] === 0) continue;
			const left = x > 0 && data[(index - 1) * 4 + 3] === 0;
			const right = x + 1 < width && data[(index + 1) * 4 + 3] === 0;
			const up = y > 0 && data[(index - width) * 4 + 3] === 0;
			const down = y + 1 < height && data[(index + width) * 4 + 3] === 0;
			if (left || right || up || down) eroded[index] = 1;
		}
	}
	for (let index = 0; index < eroded.length; index += 1) {
		if (eroded[index]) data[index * 4 + 3] = 0;
	}

	bleedSubjectColour(data, width, height);
}

const BLEED_RADIUS = 4;

function bleedSubjectColour(data: Uint8ClampedArray, width: number, height: number): void {
	const pixels = width * height;
	let frontier = new Int32Array(pixels);
	let next = new Int32Array(pixels);
	const claimed = new Uint8Array(pixels);
	let count = 0;

	for (let index = 0; index < pixels; index += 1) {
		if (data[index * 4 + 3] !== 0) {
			claimed[index] = 1;
			frontier[count++] = index;
		}
	}
	if (!count || count === pixels) return;

	for (let step = 0; step < BLEED_RADIUS && count; step += 1) {
		let nextCount = 0;
		const grow = (from: number, to: number) => {
			if (claimed[to]) return;
			claimed[to] = 1;
			data[to * 4] = data[from * 4];
			data[to * 4 + 1] = data[from * 4 + 1];
			data[to * 4 + 2] = data[from * 4 + 2];
			next[nextCount++] = to;
		};

		for (let cursor = 0; cursor < count; cursor += 1) {
			const index = frontier[cursor];
			const x = index % width;
			const y = (index - x) / width;
			if (x > 0) grow(index, index - 1);
			if (x + 1 < width) grow(index, index + 1);
			if (y > 0) grow(index, index - width);
			if (y + 1 < height) grow(index, index + width);
		}

		const swap = frontier;
		frontier = next;
		next = swap;
		count = nextCount;
	}
}

function localSkullVertex(global: number): number {
	return global - FACE_VERTEX_COUNT;
}

/**
 * How squarely a band triangle faces the reference camera, from -1 to 1.
 *
 * The reference is laid out with +z toward the camera, so the z component of the
 * triangle's own normal is the whole answer. It has to be the triangle normal rather than
 * anything derived from the head basis: the basis rotates with the head, so a basis-local
 * test scores every reference identically and blends the front of the skull into the
 * profile shots. Skull winding gives inward normals, hence the negation.
 */
export function bandTriangleFacing(
	band3d: Float32Array,
	a: number,
	b: number,
	c: number
): number {
	const ax = band3d[a * 3];
	const ay = band3d[a * 3 + 1];
	const az = band3d[a * 3 + 2];
	const e1x = band3d[b * 3] - ax;
	const e1y = band3d[b * 3 + 1] - ay;
	const e1z = band3d[b * 3 + 2] - az;
	const e2x = band3d[c * 3] - ax;
	const e2y = band3d[c * 3 + 1] - ay;
	const e2z = band3d[c * 3 + 2] - az;

	const nx = e1y * e2z - e1z * e2y;
	const ny = e1z * e2x - e1x * e2z;
	const nz = e1x * e2y - e1y * e2x;
	const length = Math.hypot(nx, ny, nz);
	if (!(length > 1e-9)) return 0;
	return -nz / length;
}

function prepareBandView(reference: DetectedReference): PreparedBandView | null {
	const scale = Math.min(1, SAMPLE_WIDTH / reference.image.width);
	const width = Math.max(1, Math.round(reference.image.width * scale));
	const height = Math.max(1, Math.round(reference.image.height * scale));

	const source = createCanvas(width, height);
	const context = context2d(source);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(reference.image, 0, 0, width, height);
	const image = context.getImageData(0, 0, width, height);
	removeStudioBackground(image.data, width, height);
	context.putImageData(image, 0, 0);

	const facePositions = new Float32Array(FACE_VERTEX_COUNT * 3);
	for (let index = 0; index < FACE_VERTEX_COUNT; index += 1) {
		const landmark = reference.landmarks[index];
		if (!landmark) return null;
		facePositions[index * 3] = landmark.x * width;
		facePositions[index * 3 + 1] = -landmark.y * height;
		facePositions[index * 3 + 2] = -landmark.z * width;
	}

	const basis = createHeadBasis();
	if (!computeHeadBasis(facePositions, basis)) return null;

	const band3d = new Float32Array(SKULL_VERTEX_COUNT * 3);
	writeSkullBand(facePositions, basis, band3d);

	const imageBand = new Float32Array(SKULL_VERTEX_COUNT * 2);
	for (let vertex = 0; vertex < SKULL_VERTEX_COUNT; vertex += 1) {
		imageBand[vertex * 2] = band3d[vertex * 3];
		imageBand[vertex * 2 + 1] = -band3d[vertex * 3 + 1];
	}

	return {
		source,
		priority: POSE_PRIORITY[reference.pose] ?? 1,
		supplementary: SUPPLEMENTARY_POSES.has(reference.pose),
		imageBand,
		band3d
	};
}

function atlasPoint(ring: number, position: number): Point {
	const { u, v } = skullBandUv(ring, position);
	return [u * HEAD_ATLAS_WIDTH, v * HEAD_ATLAS_HEIGHT];
}

function atlasVertex(global: number): Point {
	const vertex = localSkullVertex(global);
	const ring = (vertex / SKULL_RING_STRIDE) | 0;
	const position = vertex % SKULL_RING_STRIDE;
	return atlasPoint(ring, position);
}

function drawBandTriangle(
	context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	view: PreparedBandView,
	a: number,
	b: number,
	c: number,
	alpha: number
): void {
	if (alpha <= 0) return;
	const source = (global: number): Point => {
		const vertex = localSkullVertex(global);
		return [view.imageBand[vertex * 2], view.imageBand[vertex * 2 + 1]];
	};

	context.save();
	context.globalAlpha = alpha;
	drawWarpedTriangle(
		context,
		view.source,
		[source(a), source(b), source(c)],
		[atlasVertex(a), atlasVertex(b), atlasVertex(c)]
	);
	context.restore();
}

function markCovered(
	context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	a: number,
	b: number,
	c: number
): void {
	const points = [atlasVertex(a), atlasVertex(b), atlasVertex(c)];
	context.beginPath();
	context.moveTo(points[0][0], points[0][1]);
	context.lineTo(points[1][0], points[1][1]);
	context.lineTo(points[2][0], points[2][1]);
	context.closePath();
	context.fill();
}

/**
 * Rank the references that can see one band triangle.
 *
 * Averaging every view that can see a triangle is what turns hair and ears into mush: the
 * references are separate generations, so they never agree pixel for pixel. One winner
 * keeps the detail, and the runner-up only softens the boundary between two territories.
 *
 * The supplementary views are held back rather than ranked alongside the rest, because a
 * priority number cannot express "only when there is nothing else": they see almost every
 * triangle at some angle, so any priority high enough to let them cover the back is high
 * enough to let them take the sides too.
 */
export function chooseBandViews<View extends BandViewCandidate>(
	primary: readonly View[],
	supplementary: readonly View[],
	a: number,
	b: number,
	c: number
): { best: View; share: number; runnerUp: View | null } | null {
	let best: View | null = null;
	let bestWeight = 0;
	let runnerUp: View | null = null;
	let runnerUpWeight = 0;

	const consider = (candidates: readonly View[]) => {
		for (const view of candidates) {
			const facing = bandTriangleFacing(view.band3d, a, b, c);
			if (facing <= MIN_FACING) continue;
			const weight = facing * facing * view.priority;
			if (weight > bestWeight) {
				runnerUp = best;
				runnerUpWeight = bestWeight;
				best = view;
				bestWeight = weight;
			} else if (weight > runnerUpWeight) {
				runnerUp = view;
				runnerUpWeight = weight;
			}
		}
	};

	consider(primary);
	if (!best) consider(supplementary);
	if (!best) return null;

	return {
		best,
		runnerUp,
		share: runnerUp ? Math.min(BLEND_CEILING, runnerUpWeight / (bestWeight + runnerUpWeight)) : 0
	};
}

/** Paint each band triangle from the reference that sees it best. Returns the misses. */
function paintBestViews(
	context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	coverage: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	views: readonly PreparedBandView[]
): number {
	const primary = views.filter((view) => !view.supplementary);
	const supplementary = views.filter((view) => view.supplementary);
	let uncovered = 0;

	for (let offset = 0; offset < SKULL_INDICES.length; offset += 3) {
		const a = SKULL_INDICES[offset];
		const b = SKULL_INDICES[offset + 1];
		const c = SKULL_INDICES[offset + 2];

		const chosen = chooseBandViews(
			primary,
			supplementary,
			localSkullVertex(a),
			localSkullVertex(b),
			localSkullVertex(c)
		);
		if (!chosen) {
			uncovered += 1;
			continue;
		}

		drawBandTriangle(context, chosen.best, a, b, c, 1);
		if (chosen.runnerUp) drawBandTriangle(context, chosen.runnerUp, a, b, c, chosen.share);
		markCovered(coverage, a, b, c);
	}

	return uncovered;
}

/**
 * Carry the last sampled row of each column down over the rows nothing photographed.
 *
 * The reference set stops at the ears; the nape and the back of the crown are in no
 * photograph at all. Holding the nearest sampled row reads as hair continuing around the
 * head, where sampling the references anyway drags face pixels onto the back of the skull.
 * Texels that are transparent because the character does not fill them there stay
 * transparent — the covered mask, not alpha, decides what needs filling.
 */
export function extendUncoveredRows(
	pixels: Uint8ClampedArray,
	covered: Uint8ClampedArray,
	width: number,
	height: number
): void {
	for (let x = 0; x < width; x += 1) {
		let sourceRow = -1;
		for (let y = 0; y < height; y += 1) {
			const index = y * width + x;
			if (covered[index * 4 + 3] > 127) {
				sourceRow = y;
				continue;
			}
			if (sourceRow < 0) continue;
			const from = (sourceRow * width + x) * 4;
			const to = index * 4;
			pixels[to] = pixels[from];
			pixels[to + 1] = pixels[from + 1];
			pixels[to + 2] = pixels[from + 2];
			pixels[to + 3] = pixels[from + 3];
		}
	}
}

/**
 * Bake every reference view into one head strip.
 *
 * Ring 0 of the band is pinned to the face oval in each reference, so the sampled region
 * is always outside the face. Each triangle is warped into the strip row that matches its
 * ring. The canvas stays transparent where no reference put the character, so the mask
 * shows a head silhouette instead of an opaque shell around the face.
 */
export async function bakeHeadAtlas(
	references: readonly DetectedReference[],
	onView?: (completed: number, total: number) => void
): Promise<Blob> {
	const canvas = createCanvas(HEAD_ATLAS_WIDTH, HEAD_ATLAS_HEIGHT);
	const context = context2d(canvas);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';

	const coverageCanvas = createCanvas(HEAD_ATLAS_WIDTH, HEAD_ATLAS_HEIGHT);
	const coverage = context2d(coverageCanvas);
	coverage.fillStyle = '#ffffff';

	const views: PreparedBandView[] = [];
	for (let viewIndex = 0; viewIndex < references.length; viewIndex += 1) {
		const view = prepareBandView(references[viewIndex]);
		onView?.(viewIndex + 1, references.length);
		if (view) views.push(view);
		await new Promise((resolve) => setTimeout(resolve, 0));
	}
	if (!views.length) throw new Error('No reference view could be fitted to a head.');

	paintBestViews(context, coverage, views);

	const baked = context.getImageData(0, 0, HEAD_ATLAS_WIDTH, HEAD_ATLAS_HEIGHT);
	const mask = coverage.getImageData(0, 0, HEAD_ATLAS_WIDTH, HEAD_ATLAS_HEIGHT);
	extendUncoveredRows(baked.data, mask.data, HEAD_ATLAS_WIDTH, HEAD_ATLAS_HEIGHT);
	context.putImageData(baked, 0, 0);

	return canvasToPng(canvas);
}
