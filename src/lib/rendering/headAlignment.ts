export const HEAD_ANCHORS = {
	forehead: 10,
	chin: 152,
	left: 234,
	right: 454
} as const;

/**
 * Skull proportions relative to the tracked face anchors.
 *
 * Vertical distances are in units of the forehead-to-chin span, horizontal and depth
 * ones in units of the temple-to-temple span. The anchors sit on the face itself, so
 * every span is padded past bare bone: breadth has to clear the ears and the hair at
 * the sides, depth has to clear the hair at the back, and height has to clear the hair
 * above the crown. The mask only hides the real head if it is comfortably larger than it.
 *
 * Height gets less headroom than the other two. The ellipsoid is pinned at the chin, so
 * all of it goes into the dome above the forehead — and that dome is the only part of the
 * mask not driven by landmarks. Padding it as generously as the sides inflates the crown
 * against a face that stays at its true size, which reads as a character with far too
 * much hair rather than as a safety margin.
 */
export const HEAD_HALF_BREADTH = 0.7;
export const HEAD_HALF_HEIGHT = 0.64;
export const HEAD_HALF_DEPTH = 0.72;
const HEAD_CENTER_SETBACK = 0.3;
const MIN_BREADTH_PER_HEIGHT = 0.72;
const MIN_HEIGHT_PER_BREADTH = 0.95;

export interface HeadBasis {
	centerX: number;
	centerY: number;
	centerZ: number;
	rightX: number;
	rightY: number;
	rightZ: number;
	upX: number;
	upY: number;
	upZ: number;
	forwardX: number;
	forwardY: number;
	forwardZ: number;
	radiusRight: number;
	radiusUp: number;
	radiusForward: number;
}

export function createHeadBasis(): HeadBasis {
	return {
		centerX: 0,
		centerY: 0,
		centerZ: 0,
		rightX: 1,
		rightY: 0,
		rightZ: 0,
		upX: 0,
		upY: 1,
		upZ: 0,
		forwardX: 0,
		forwardY: 0,
		forwardZ: 1,
		radiusRight: 0,
		radiusUp: 0,
		radiusForward: 0
	};
}

/**
 * Fit a head-sized ellipsoid to projected face landmarks.
 *
 * The basis rotates with the head because it is rebuilt from the live landmark
 * positions, and the radii come from measured anchor distances instead of constants.
 */
export function computeHeadBasis(positions: Float32Array, target: HeadBasis): boolean {
	const left = HEAD_ANCHORS.left * 3;
	const right = HEAD_ANCHORS.right * 3;
	const forehead = HEAD_ANCHORS.forehead * 3;
	const chin = HEAD_ANCHORS.chin * 3;

	let rightAxisX = positions[right] - positions[left];
	let rightAxisY = positions[right + 1] - positions[left + 1];
	let rightAxisZ = positions[right + 2] - positions[left + 2];
	const breadth = Math.hypot(rightAxisX, rightAxisY, rightAxisZ);
	if (!(breadth > 1e-6)) return false;
	rightAxisX /= breadth;
	rightAxisY /= breadth;
	rightAxisZ /= breadth;

	let upAxisX = positions[forehead] - positions[chin];
	let upAxisY = positions[forehead + 1] - positions[chin + 1];
	let upAxisZ = positions[forehead + 2] - positions[chin + 2];
	const height = Math.hypot(upAxisX, upAxisY, upAxisZ);
	if (!(height > 1e-6)) return false;

	const projection = upAxisX * rightAxisX + upAxisY * rightAxisY + upAxisZ * rightAxisZ;
	upAxisX -= projection * rightAxisX;
	upAxisY -= projection * rightAxisY;
	upAxisZ -= projection * rightAxisZ;
	const upLength = Math.hypot(upAxisX, upAxisY, upAxisZ);
	if (!(upLength > 1e-6)) return false;
	upAxisX /= upLength;
	upAxisY /= upLength;
	upAxisZ /= upLength;

	let forwardX = rightAxisY * upAxisZ - rightAxisZ * upAxisY;
	let forwardY = rightAxisZ * upAxisX - rightAxisX * upAxisZ;
	let forwardZ = rightAxisX * upAxisY - rightAxisY * upAxisX;
	const forwardLength = Math.hypot(forwardX, forwardY, forwardZ);
	if (!(forwardLength > 1e-6)) return false;
	forwardX /= forwardLength;
	forwardY /= forwardLength;
	forwardZ /= forwardLength;
	if (forwardZ < 0) {
		forwardX = -forwardX;
		forwardY = -forwardY;
		forwardZ = -forwardZ;
	}

	// Yaw shortens the measured breadth and pitch shortens the measured height, so
	// each span is floored by the other to keep the fitted head stable while turning.
	const effectiveBreadth = Math.max(breadth, height * MIN_BREADTH_PER_HEIGHT);
	const effectiveHeight = Math.max(height, breadth * MIN_HEIGHT_PER_BREADTH);

	target.radiusRight = HEAD_HALF_BREADTH * effectiveBreadth;
	target.radiusUp = HEAD_HALF_HEIGHT * effectiveHeight;
	target.radiusForward = HEAD_HALF_DEPTH * effectiveBreadth;

	target.rightX = rightAxisX;
	target.rightY = rightAxisY;
	target.rightZ = rightAxisZ;
	target.upX = upAxisX;
	target.upY = upAxisY;
	target.upZ = upAxisZ;
	target.forwardX = forwardX;
	target.forwardY = forwardY;
	target.forwardZ = forwardZ;

	const midX = (positions[left] + positions[right]) * 0.5;
	const midY = (positions[left + 1] + positions[right + 1]) * 0.5;
	const midZ = (positions[left + 2] + positions[right + 2]) * 0.5;
	const midAboveChin =
		(midX - positions[chin]) * upAxisX +
		(midY - positions[chin + 1]) * upAxisY +
		(midZ - positions[chin + 2]) * upAxisZ;
	const rise = target.radiusUp - midAboveChin;
	const setback = HEAD_CENTER_SETBACK * target.radiusForward;

	target.centerX = midX + upAxisX * rise - forwardX * setback;
	target.centerY = midY + upAxisY * rise - forwardY * setback;
	target.centerZ = midZ + upAxisZ * rise - forwardZ * setback;
	return true;
}

/** World position of a head-local unit direction on the fitted ellipsoid. */
export function headSurfacePoint(
	basis: HeadBasis,
	x: number,
	y: number,
	z: number,
	out: { x: number; y: number; z: number }
): void {
	const right = basis.radiusRight * x;
	const up = basis.radiusUp * y;
	const forward = basis.radiusForward * z;
	out.x = basis.centerX + basis.rightX * right + basis.upX * up + basis.forwardX * forward;
	out.y = basis.centerY + basis.rightY * right + basis.upY * up + basis.forwardY * forward;
	out.z = basis.centerZ + basis.rightZ * right + basis.upZ * up + basis.forwardZ * forward;
}

/** World outward normal of a head-local unit direction on the fitted ellipsoid. */
export function headSurfaceNormal(
	basis: HeadBasis,
	x: number,
	y: number,
	z: number,
	out: { x: number; y: number; z: number }
): void {
	const right = x / Math.max(1e-6, basis.radiusRight);
	const up = y / Math.max(1e-6, basis.radiusUp);
	const forward = z / Math.max(1e-6, basis.radiusForward);
	const nx = basis.rightX * right + basis.upX * up + basis.forwardX * forward;
	const ny = basis.rightY * right + basis.upY * up + basis.forwardY * forward;
	const nz = basis.rightZ * right + basis.upZ * up + basis.forwardZ * forward;
	const length = Math.hypot(nx, ny, nz) || 1;
	out.x = nx / length;
	out.y = ny / length;
	out.z = nz / length;
}
