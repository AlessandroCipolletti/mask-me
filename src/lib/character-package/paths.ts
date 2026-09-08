import {
	REFERENCE_POSES,
	V1_DIRECTORIES,
	V1_PATHS,
	type ReferencePose
} from '../character/constants';
import type { CharacterAssetPath, CharacterImageMediaType } from '../character/types';

const CORE_PATHS = new Set<string>([
	V1_PATHS.manifest,
	V1_PATHS.faceTexture,
	V1_PATHS.mouthTexture,
	V1_PATHS.faceMapping,
	...REFERENCE_POSES.map(V1_PATHS.reference),
	...REFERENCE_POSES.map(V1_PATHS.landmarks)
]);
const ATTACHMENT_PATH = /^attachments\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.(?:png|jpe?g|webp)$/;
const NESTED_ARCHIVE_EXTENSION = /\.(?:zip|zipx|jar|apk|ipa|7z|rar|tar|tgz|gz|bz2|xz)$/i;

export function isSafeArchivePath(path: string, directory = false): boolean {
	const candidate = directory ? path.replace(/\/+$/, '') : path;
	if (
		candidate.length === 0 ||
		candidate.length > 240 ||
		candidate.includes('\0') ||
		candidate.includes('\\') ||
		candidate.startsWith('/') ||
		/^[A-Za-z]:/.test(candidate) ||
		candidate.split('/').some((part) => part === '' || part === '.' || part === '..')
	) {
		return false;
	}
	if (directory) return V1_DIRECTORIES.has(`${candidate}/`);
	if (NESTED_ARCHIVE_EXTENSION.test(candidate)) return false;
	return CORE_PATHS.has(candidate) || ATTACHMENT_PATH.test(candidate);
}

export function isCharacterAssetPath(path: string): path is CharacterAssetPath {
	return path !== V1_PATHS.manifest && isSafeArchivePath(path);
}

export function mediaTypeForPath(
	path: CharacterAssetPath
): CharacterImageMediaType | 'application/json' {
	if (path.endsWith('.json')) return 'application/json';
	if (path.endsWith('.png')) return 'image/png';
	if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
	if (path.endsWith('.webp')) return 'image/webp';
	throw new Error(`No allowed media type for ${path}`);
}

export function referencePoseForPath(path: string): ReferencePose | undefined {
	return REFERENCE_POSES.find((pose) => V1_PATHS.reference(pose) === path);
}
