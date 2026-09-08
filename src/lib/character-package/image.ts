import { PACKAGE_LIMITS } from '../character/constants';
import type { CharacterImageMediaType } from '../character/types';

export interface ImageDimensions {
	readonly width: number;
	readonly height: number;
}

function isPrefix(bytes: Uint8Array, expected: readonly number[]): boolean {
	return expected.every((byte, index) => bytes[index] === byte);
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
	return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
	return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
	return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
	return (
		bytes[offset] * 0x1000000 +
		(bytes[offset + 1] << 16) +
		(bytes[offset + 2] << 8) +
		bytes[offset + 3]
	);
}

function pngDimensions(bytes: Uint8Array): ImageDimensions | undefined {
	if (
		bytes.length < 24 ||
		!isPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
		String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR'
	) {
		return undefined;
	}
	return { width: readUint32BE(bytes, 16), height: readUint32BE(bytes, 20) };
}

const JPEG_START_OF_FRAME = new Set([
	0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);

function jpegDimensions(bytes: Uint8Array): ImageDimensions | undefined {
	if (bytes.length < 4 || !isPrefix(bytes, [0xff, 0xd8, 0xff])) return undefined;
	let offset = 2;
	while (offset + 3 < bytes.length) {
		while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
		if (offset >= bytes.length) break;
		const marker = bytes[offset++];
		if (marker === 0xd9 || marker === 0xda) break;
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
		if (offset + 2 > bytes.length) break;
		const length = readUint16BE(bytes, offset);
		if (length < 2 || offset + length > bytes.length) break;
		if (JPEG_START_OF_FRAME.has(marker) && length >= 7) {
			return {
				height: readUint16BE(bytes, offset + 3),
				width: readUint16BE(bytes, offset + 5)
			};
		}
		offset += length;
	}
	return undefined;
}

function webpDimensions(bytes: Uint8Array): ImageDimensions | undefined {
	if (
		bytes.length < 30 ||
		String.fromCharCode(...bytes.subarray(0, 4)) !== 'RIFF' ||
		String.fromCharCode(...bytes.subarray(8, 12)) !== 'WEBP'
	) {
		return undefined;
	}
	const chunk = String.fromCharCode(...bytes.subarray(12, 16));
	if (chunk === 'VP8X') {
		return {
			width: readUint24LE(bytes, 24) + 1,
			height: readUint24LE(bytes, 27) + 1
		};
	}
	if (chunk === 'VP8L' && bytes[20] === 0x2f) {
		return {
			width: 1 + (bytes[21] | ((bytes[22] & 0x3f) << 8)),
			height: 1 + ((bytes[22] >> 6) | (bytes[23] << 2) | ((bytes[24] & 0x0f) << 10))
		};
	}
	if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
		return {
			width: readUint16LE(bytes, 26) & 0x3fff,
			height: readUint16LE(bytes, 28) & 0x3fff
		};
	}
	return undefined;
}

export function inspectImage(
	bytes: Uint8Array,
	expectedMediaType: CharacterImageMediaType
): ImageDimensions {
	const dimensions =
		expectedMediaType === 'image/png'
			? pngDimensions(bytes)
			: expectedMediaType === 'image/jpeg'
				? jpegDimensions(bytes)
				: webpDimensions(bytes);
	if (!dimensions) {
		throw new Error(`Bytes do not match declared media type ${expectedMediaType}`);
	}
	if (
		dimensions.width < 1 ||
		dimensions.height < 1 ||
		dimensions.width > PACKAGE_LIMITS.maxImageDimension ||
		dimensions.height > PACKAGE_LIMITS.maxImageDimension
	) {
		throw new Error(
			`Image dimensions ${dimensions.width}x${dimensions.height} exceed supported limits`
		);
	}
	return dimensions;
}
