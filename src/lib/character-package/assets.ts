import type {
	CharacterAsset,
	CharacterAssetPath,
	CharacterAssetRecord,
	CharacterImageMediaType
} from '../character/types';
import { sha256 } from './hash';
import { inspectImage } from './image';
import { isCharacterAssetPath, mediaTypeForPath } from './paths';

export async function createCharacterAsset(
	path: string,
	bytes: Uint8Array,
	mediaType = isCharacterAssetPath(path) ? mediaTypeForPath(path) : undefined
): Promise<CharacterAsset> {
	if (!isCharacterAssetPath(path)) throw new Error(`Asset path is not allowed: ${path}`);
	if (!mediaType || mediaType !== mediaTypeForPath(path)) {
		throw new Error(`Media type does not match path: ${path}`);
	}
	const ownedBytes = new Uint8Array(bytes);
	const digest = await sha256(ownedBytes);
	if (mediaType === 'application/json') {
		let value: unknown;
		try {
			value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(ownedBytes));
		} catch {
			throw new Error(`${path} is not valid UTF-8 JSON`);
		}
		return { path, bytes: ownedBytes, mediaType, sha256: digest, value };
	}
	const dimensions = inspectImage(ownedBytes, mediaType);
	return { path, bytes: ownedBytes, mediaType, sha256: digest, ...dimensions };
}

export function assetRecord(asset: CharacterAsset): CharacterAssetRecord {
	if (asset.mediaType === 'application/json') {
		return {
			path: asset.path,
			mediaType: asset.mediaType,
			bytes: asset.bytes.byteLength,
			sha256: asset.sha256
		};
	}
	return {
		path: asset.path,
		mediaType: asset.mediaType as CharacterImageMediaType,
		bytes: asset.bytes.byteLength,
		width: asset.width,
		height: asset.height,
		sha256: asset.sha256
	};
}

export function assetMap(
	assets: readonly CharacterAsset[]
): ReadonlyMap<CharacterAssetPath, CharacterAsset> {
	const result = new Map<CharacterAssetPath, CharacterAsset>();
	for (const asset of assets) {
		if (result.has(asset.path)) throw new Error(`Duplicate asset path: ${asset.path}`);
		result.set(asset.path, asset);
	}
	return result;
}
