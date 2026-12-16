import { OPTIONAL_REFERENCE_POSES, PACKAGE_LIMITS, V1_PATHS } from '../character/constants';
import { validateCharacterManifest } from '../character/manifest.schema';
import type {
	CharacterAsset,
	CharacterAssetPath,
	CharacterImageAsset,
	CharacterJsonAsset,
	CharacterPackage,
	CharacterPackageImportResult,
	LoadedCharacter,
	ManifestIssue
} from '../character/types';
import { equalDigest, sha256 } from './hash';
import { inspectImage } from './image';
import { isCharacterAssetPath, mediaTypeForPath } from './paths';

const textDecoder = new TextDecoder('utf-8', { fatal: true });

function corrupt(path: string, message: string): CharacterPackageImportResult {
	return { status: 'corrupt', issues: [{ path, message }] };
}

function isLoadedCharacter(
	value: LoadedCharacter | readonly ManifestIssue[]
): value is LoadedCharacter {
	return !Array.isArray(value);
}

function parseJson(bytes: Uint8Array, path: string): unknown {
	try {
		return JSON.parse(textDecoder.decode(bytes));
	} catch {
		throw new Error(`${path} is not valid UTF-8 JSON`);
	}
}

export async function validateCharacterPackage(
	manifestInput: unknown,
	rawAssets: ReadonlyMap<string, Uint8Array>
): Promise<CharacterPackageImportResult> {
	const manifestResult = validateCharacterManifest(manifestInput);
	if (manifestResult.status !== 'current') return manifestResult;
	const manifest = manifestResult.manifest;

	if (rawAssets.size !== manifest.assets.length) {
		return corrupt(
			'assets',
			`Archive has ${rawAssets.size} assets but manifest declares ${manifest.assets.length}`
		);
	}

	const totalBytes = Array.from(rawAssets.values()).reduce(
		(total, bytes) => total + bytes.byteLength,
		0
	);
	if (totalBytes > PACKAGE_LIMITS.maxUncompressedBytes) {
		return corrupt('assets', 'Package exceeds the uncompressed size limit');
	}

	const assets = new Map<CharacterAssetPath, CharacterAsset>();
	for (const record of manifest.assets) {
		if (!isCharacterAssetPath(record.path)) {
			return corrupt(record.path, 'Asset path is not allowed in a v1 package');
		}
		const bytes = rawAssets.get(record.path);
		if (!bytes) return corrupt(record.path, 'Declared asset is missing');
		if (bytes.byteLength !== record.bytes) {
			return corrupt(
				record.path,
				`Byte length mismatch: expected ${record.bytes}, received ${bytes.byteLength}`
			);
		}
		if (bytes.byteLength > PACKAGE_LIMITS.maxEntryBytes) {
			return corrupt(record.path, 'Asset exceeds the per-entry size limit');
		}
		if (mediaTypeForPath(record.path) !== record.mediaType) {
			return corrupt(record.path, 'Media type does not match the asset file extension');
		}

		const digest = await sha256(bytes);
		if (!equalDigest(digest, record.sha256)) {
			return corrupt(record.path, 'SHA-256 verification failed');
		}

		if (record.mediaType === 'application/json') {
			try {
				const value = parseJson(bytes, record.path);
				const asset: CharacterJsonAsset = {
					path: record.path,
					mediaType: record.mediaType,
					bytes,
					sha256: digest,
					value
				};
				assets.set(record.path, asset);
			} catch (error) {
				return corrupt(record.path, error instanceof Error ? error.message : 'Invalid JSON asset');
			}
		} else {
			try {
				const dimensions = inspectImage(bytes, record.mediaType);
				if (dimensions.width !== record.width || dimensions.height !== record.height) {
					return corrupt(
						record.path,
						`Image dimensions mismatch: expected ${record.width}x${record.height}, received ${dimensions.width}x${dimensions.height}`
					);
				}
				if (record.path.startsWith('references/') && dimensions.width !== dimensions.height) {
					return corrupt(record.path, 'Reference images must be square');
				}
				const asset: CharacterImageAsset = {
					path: record.path,
					mediaType: record.mediaType,
					bytes,
					sha256: digest,
					...dimensions
				};
				assets.set(record.path, asset);
			} catch (error) {
				return corrupt(record.path, error instanceof Error ? error.message : 'Invalid image asset');
			}
		}
	}

	for (const path of rawAssets.keys()) {
		if (!manifest.assets.some((asset) => asset.path === path)) {
			return corrupt(path, 'Archive contains an undeclared asset');
		}
	}

	const characterPackage: CharacterPackage = { manifest, assets };
	const loadedResult = toLoadedCharacter(characterPackage);
	if (!isLoadedCharacter(loadedResult)) return { status: 'corrupt', issues: loadedResult };
	return { status: 'current', package: characterPackage, loaded: loadedResult };
}

function requiredAsset<T extends CharacterAsset>(
	characterPackage: CharacterPackage,
	path: CharacterAssetPath,
	mediaType: T['mediaType'],
	issues: ManifestIssue[]
): T | undefined {
	const asset = characterPackage.assets.get(path);
	if (!asset || asset.mediaType !== mediaType) {
		issues.push({ path, message: `Missing required ${mediaType} asset` });
		return undefined;
	}
	return asset as T;
}

export function toLoadedCharacter(
	characterPackage: CharacterPackage
): LoadedCharacter | readonly ManifestIssue[] {
	const issues: ManifestIssue[] = [];
	const faceTexture = requiredAsset<CharacterImageAsset>(
		characterPackage,
		V1_PATHS.faceTexture,
		'image/png',
		issues
	);
	const mouthInterior = requiredAsset<CharacterImageAsset>(
		characterPackage,
		V1_PATHS.mouthTexture,
		'image/png',
		issues
	);
	const faceMapping = requiredAsset<CharacterJsonAsset>(
		characterPackage,
		V1_PATHS.faceMapping,
		'application/json',
		issues
	);

	const references = {} as Record<string, CharacterImageAsset>;
	const landmarks = {} as Record<string, CharacterJsonAsset>;
	const optionalReferences = new Set<string>(OPTIONAL_REFERENCE_POSES);
	for (const declaration of characterPackage.manifest.references) {
		const { pose } = declaration;
		const reference = requiredAsset<CharacterImageAsset>(
			characterPackage,
			declaration.path,
			'image/png',
			issues
		);
		if (reference) references[pose] = reference;

		if (!optionalReferences.has(pose)) {
			const landmark = requiredAsset<CharacterJsonAsset>(
				characterPackage,
				V1_PATHS.landmarks(pose),
				'application/json',
				issues
			);
			if (landmark) landmarks[pose] = landmark;
		} else {
			const landmarkAsset = characterPackage.assets.get(V1_PATHS.landmarks(pose));
			if (landmarkAsset?.mediaType === 'application/json') {
				landmarks[pose] = landmarkAsset;
			}
		}
	}

	const attachments: CharacterImageAsset[] = [];
	for (const declaration of characterPackage.manifest.renderer.attachments) {
		const attachment = requiredAsset<CharacterImageAsset>(
			characterPackage,
			declaration.path,
			declaration.mediaType,
			issues
		);
		if (attachment) attachments.push(attachment);
	}

	if (issues.length || !faceTexture || !mouthInterior || !faceMapping) return issues;
	return {
		manifest: characterPackage.manifest,
		assets: {
			faceTexture,
			mouthInterior,
			faceMapping,
			references,
			landmarks,
			attachments
		}
	};
}
