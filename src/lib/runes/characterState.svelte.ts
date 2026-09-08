export interface RuntimeCharacter {
	id: string;
	displayName: string;
	faceTextureUrl: string | null;
	mouthTextureUrl: string | null;
	downloadBlob: Blob | null;
}

const DEFAULT_CHARACTER: RuntimeCharacter = {
	id: 'builtin-default',
	displayName: 'Default mask',
	faceTextureUrl: null,
	mouthTextureUrl: null,
	downloadBlob: null
};

export class CharacterState {
	active = $state<RuntimeCharacter>(DEFAULT_CHARACTER);

	activate(character: RuntimeCharacter): void {
		const previous = this.active;
		this.active = character;
		if (previous.id !== DEFAULT_CHARACTER.id) {
			if (previous.faceTextureUrl) URL.revokeObjectURL(previous.faceTextureUrl);
			if (previous.mouthTextureUrl) URL.revokeObjectURL(previous.mouthTextureUrl);
		}
	}

	reset(): void {
		this.activate(DEFAULT_CHARACTER);
	}
}

export const characterState = new CharacterState();
