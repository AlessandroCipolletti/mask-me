import type { Sha256Digest } from '../character/types';

function webCrypto(): Crypto {
	const implementation = globalThis.crypto;
	if (!implementation?.subtle) {
		throw new Error('Web Crypto SHA-256 is not available in this environment');
	}
	return implementation;
}

export async function sha256(data: Uint8Array | ArrayBuffer | Blob): Promise<Sha256Digest> {
	let bytes: Uint8Array;
	if (data instanceof Blob) {
		bytes = new Uint8Array(await data.arrayBuffer());
	} else if (data instanceof ArrayBuffer) {
		bytes = new Uint8Array(data);
	} else {
		bytes = new Uint8Array(data);
	}

	const owned = Uint8Array.from(bytes);
	const digest = new Uint8Array(await webCrypto().subtle.digest('SHA-256', owned.buffer));
	const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return `sha256-${hex}`;
}

/** Constant-time with respect to matching digest length. */
export function equalDigest(left: string, right: string): boolean {
	if (left.length !== right.length) return false;
	let difference = 0;
	for (let index = 0; index < left.length; index += 1) {
		difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
	}
	return difference === 0;
}
