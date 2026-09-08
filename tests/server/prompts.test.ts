import { describe, expect, it } from 'vitest';
import { canonicalPrompt, referencePosePrompt } from '../../src/lib/api/prompts';

describe('character image prompts', () => {
	it('preserves the user description while enforcing canonical capture requirements', () => {
		const prompt = canonicalPrompt('A friendly orange cat robot');
		expect(prompt).toContain('A friendly orange cat robot');
		expect(prompt).toContain('mouth fully closed');
		expect(prompt).toContain('exactly one centered fictional character');
	});

	it('anchors every reference to the canonical identity', () => {
		const prompt = referencePosePrompt('right-open');
		expect(prompt).toContain('only identity reference');
		expect(prompt).toContain('30–40 degrees');
		expect(prompt).toContain('clearly open the jaw');
	});
});
