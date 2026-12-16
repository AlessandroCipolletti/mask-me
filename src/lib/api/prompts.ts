import type { ReferencePose } from './contracts';

const OUTPUT_RULES = [
	'exactly one centered fictional character',
	'head and face fill most of the square image while the complete head, ears, and hair remain visible',
	'the crown, both ears, and the entire hair or fur silhouette stay inside the frame with a small margin, never cropped by an edge',
	'minimal or no shoulders and body',
	'even soft studio lighting',
	// The matte that turns the reference into a transparent cut-out flood-fills inward
	// from the corners, so anything but a genuinely uniform backdrop either survives as a
	// halo around the character or eats into it.
	'the background is one perfectly flat uniform colour, with no gradient, vignette, texture, pattern, prop, or cast shadow anywhere in it',
	'the background colour is clearly different from every colour on the character, and a margin of it stays visible all the way around the head',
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
		'Turn the head 30–40 degrees to the character’s right and clearly open the jaw in a relaxed non-smiling expression so the character-appropriate cavity, teeth, and tongue are visible.',
	'left-profile':
		'Turn the head 55–65 degrees to the character’s left, keeping a neutral expression, eyes open, and mouth fully closed. The whole side of the head must be readable: the ear, the temple, the jawline, and the hair or fur covering the side and the back of the skull.',
	'right-profile':
		'Turn the head 55–65 degrees to the character’s right, keeping a neutral expression, eyes open, and mouth fully closed. The whole side of the head must be readable: the ear, the temple, the jawline, and the hair or fur covering the side and the back of the skull.',
	'front-crown':
		'Keep the head front-facing and centered but tip it forward 25–35 degrees, chin towards the chest, with the camera still at eye level, so the top of the skull and the hair or fur growing over the crown are clearly visible above the forehead. Keep a neutral expression, eyes open and looking towards the camera, and mouth fully closed. Both eyes, the nose, and the mouth must stay visible.',
	'front-wide-open':
		'Keep the head straight-on and front-facing and drop the jaw as far as it will go, into a wide astonished gape rather than a smile or a shout. The inside of the mouth is the subject of this image: the upper and lower teeth or fangs, the gums, the tongue lying on the floor of the mouth, the inner cheeks, and the dark throat behind them must all be clearly lit, in focus, and readable. Keep the eyes open and the head in exactly the same position and scale as the canonical portrait — only the jaw moves.',
	'left-deep-profile':
		'Turn the head 75–85 degrees to the character’s left into a deep profile, keeping a neutral expression and mouth fully closed. Only the left side of the head should be visible: the ear, the temple, the cheek, the jawline, and the hair or fur along the side and back of the skull must be sharp and unobstructed. The far eye and the bridge of the nose must not appear.',
	'right-deep-profile':
		'Turn the head 75–85 degrees to the character’s right into a deep profile, keeping a neutral expression and mouth fully closed. Only the right side of the head should be visible: the ear, the temple, the cheek, the jawline, and the hair or fur along the side and back of the skull must be sharp and unobstructed. The far eye and the bridge of the nose must not appear.'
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
