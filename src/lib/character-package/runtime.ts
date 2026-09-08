import type { CharacterPackage, LoadedCharacter, ManifestIssue } from '$lib/character';
import { characterState } from '$lib/runes/characterState.svelte';
import { toLoadedCharacter } from './validate';

function isLoaded(value: LoadedCharacter | readonly ManifestIssue[]): value is LoadedCharacter {
	return !Array.isArray(value);
}

function imageUrl(bytes: Uint8Array, mediaType: string): string {
	const owned = new Uint8Array(bytes);
	return URL.createObjectURL(new Blob([owned], { type: mediaType }));
}

export function activateCharacterPackage(
	characterPackage: CharacterPackage,
	downloadBlob: Blob
): void {
	const loaded = toLoadedCharacter(characterPackage);
	if (!isLoaded(loaded)) {
		throw new Error(loaded.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
	}

	const faceTextureUrl = imageUrl(
		loaded.assets.faceTexture.bytes,
		loaded.assets.faceTexture.mediaType
	);
	const mouthTextureUrl = imageUrl(
		loaded.assets.mouthInterior.bytes,
		loaded.assets.mouthInterior.mediaType
	);

	try {
		characterState.activate({
			id: loaded.manifest.characterId,
			displayName: loaded.manifest.displayName,
			faceTextureUrl,
			mouthTextureUrl,
			downloadBlob
		});
	} catch (error) {
		URL.revokeObjectURL(faceTextureUrl);
		URL.revokeObjectURL(mouthTextureUrl);
		throw error;
	}
}
