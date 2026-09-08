import type { ReferencePose } from './contracts';

const OUTPUT_RULES = [
	'exactly one centered fictional character',
	'head and face fill most of the square image while the complete head, ears, and hair remain visible',
	'minimal or no shoulders and body',
	'even soft studio lighting',
	'plain simple background',
	'no text, watermark, border, collage, objects, environment, or extra subjects',
	'no dramatic shadows or wide-angle perspective distortion',
	'high facial detail with clearly separated eyes, eyelids or brows, nose, mouth, jaw, and cheeks',
	'a conventional two-eye, nose, and mouth topology suitable for automatic facial animation'
] as const;

const POSE_INSTRUCTIONS: Record<ReferencePose, string> = {
	'front-open':
		'Keep the head straight-on and front-facing, but clearly open the jaw in a relaxed non-smiling expression so the character-appropriate cavity, teeth, and tongue are visible.',
	'left-neutral':
		'Turn the head 30–40 degrees to the character’s left; keep a neutral expression, eyes open, and mouth fully closed.',
	'right-neutral':
		'Turn the head 30–40 degrees to the character’s right; keep a neutral expression, eyes open, and mouth fully closed.',
	'right-open':
		'Turn the head 30–40 degrees to the character’s right and clearly open the jaw in a relaxed non-smiling expression so the character-appropriate cavity, teeth, and tongue are visible.'
};

export function canonicalPrompt(characterPrompt: string): string {
	return [
		'Create the canonical identity portrait for a multi-view character reference set.',
		`Character description: ${characterPrompt.trim()}`,
		'Pose: straight-on frontal view, centered and symmetrical, looking directly into the camera with eyes open, neutral relaxed expression, and mouth fully closed.',
		`Requirements: ${OUTPUT_RULES.join('; ')}.`,
		'Honor the requested human, cartoon, animal, monster, alien, robot, or fantasy design without adding another subject. Preserve distinctive facial proportions and identity so later views can match exactly.'
	].join('\n');
}

export function referencePosePrompt(pose: ReferencePose): string {
	return [
		'Use the supplied canonical portrait as the only identity reference.',
		POSE_INSTRUCTIONS[pose],
		'Keep the exact same character, face and skull proportions, eye size and color, nose, lips and mouth, ears, hair or fur, markings, colors, materials, compatible accessories, camera distance, lens, lighting, framing, background, and visual style.',
		`Requirements: ${OUTPUT_RULES.join('; ')}.`,
		'Change only the requested pose and expression. Do not reinterpret, redesign, beautify, or add details.'
	].join('\n');
}

export const promptTemplates = {
	canonical: canonicalPrompt,
	reference: referencePosePrompt
} as const;
