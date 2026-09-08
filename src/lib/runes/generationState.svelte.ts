import { generateCharacter, type GeneratedCharacter } from '$lib/api/generateCharacter';

export class GenerationState {
	busy = $state(false);
	progress = $state('');
	error = $state<string | null>(null);
	private controller: AbortController | null = null;

	async run(description: string, turnstileToken = ''): Promise<GeneratedCharacter | null> {
		if (this.busy) return null;
		this.controller = new AbortController();
		this.busy = true;
		this.error = null;
		this.progress = 'Starting generation';

		try {
			return await generateCharacter(
				description,
				(progress) => {
					this.progress = progress.message;
				},
				this.controller.signal,
				turnstileToken
			);
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') {
				this.progress = 'Generation cancelled';
				return null;
			}
			this.error = error instanceof Error ? error.message : 'Character generation failed.';
			this.progress = '';
			return null;
		} finally {
			this.busy = false;
			this.controller = null;
		}
	}

	cancel(): void {
		this.controller?.abort();
	}

	setError(error: unknown): void {
		this.error = error instanceof Error ? error.message : 'The character could not be loaded.';
		this.progress = '';
	}

	clearError(): void {
		this.error = null;
	}
}

export const generationState = new GenerationState();
