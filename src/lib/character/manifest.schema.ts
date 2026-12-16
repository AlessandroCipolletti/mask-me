import { z } from 'zod';

import {
	CHARACTER_FORMAT,
	CHARACTER_VERSION,
	OPTIONAL_REFERENCE_POSES,
	PACKAGE_LIMITS,
	REFERENCE_POSES,
	SHA256_PATTERN,
	V1_PATHS
} from './constants';
import type { CharacterManifest, ManifestIssue, ManifestValidationResult } from './types';

const sha256Schema = z
	.string()
	.regex(SHA256_PATTERN, 'Expected a prefixed lowercase SHA-256 digest');
const safeAttachmentPathSchema = z
	.string()
	.regex(
		/^attachments\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.(?:png|jpe?g|webp)$/,
		'Invalid attachment path'
	);
const assetPathSchema = z.union([
	z.enum([
		...REFERENCE_POSES.map(V1_PATHS.reference),
		V1_PATHS.faceTexture,
		V1_PATHS.mouthTexture,
		V1_PATHS.faceMapping,
		...REFERENCE_POSES.map(V1_PATHS.landmarks)
	] as [string, ...string[]]),
	safeAttachmentPathSchema
]);
const imageMediaTypeSchema = z.enum(['image/png', 'image/jpeg', 'image/webp']);

const jsonPrimitiveSchema = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
type JsonValue =
	| z.infer<typeof jsonPrimitiveSchema>
	| { readonly [key: string]: JsonValue }
	| readonly JsonValue[];
const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
	z.union([jsonPrimitiveSchema, z.array(jsonValueSchema), z.record(z.string(), jsonValueSchema)])
);

export const referencePoseSchema = z.enum(REFERENCE_POSES);

export const referenceImageSchema = z
	.object({
		pose: referencePoseSchema,
		path: z.enum(REFERENCE_POSES.map(V1_PATHS.reference) as [string, ...string[]])
	})
	.strict();

export const characterAssetRecordSchema = z.union([
	z
		.object({
			path: assetPathSchema,
			mediaType: imageMediaTypeSchema,
			bytes: z.number().int().positive().max(PACKAGE_LIMITS.maxEntryBytes),
			width: z.number().int().positive().max(PACKAGE_LIMITS.maxImageDimension),
			height: z.number().int().positive().max(PACKAGE_LIMITS.maxImageDimension),
			sha256: sha256Schema
		})
		.strict(),
	z
		.object({
			path: assetPathSchema,
			mediaType: z.literal('application/json'),
			bytes: z.number().int().positive().max(PACKAGE_LIMITS.maxEntryBytes),
			sha256: sha256Schema
		})
		.strict()
]);

const attachmentSchema = z
	.object({
		id: z
			.string()
			.min(1)
			.max(64)
			.regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/),
		kind: z.enum(['head-silhouette', 'head-atlas']),
		path: safeAttachmentPathSchema,
		mediaType: imageMediaTypeSchema
	})
	.strict();

export const characterManifestV1Schema = z
	.object({
		format: z.literal(CHARACTER_FORMAT),
		version: z.literal(CHARACTER_VERSION),
		characterId: z.string().uuid(),
		displayName: z.string().trim().min(1).max(120),
		createdAt: z.string().datetime({ offset: true }),
		source: z.discriminatedUnion('kind', [
			z
				.object({
					kind: z.literal('fal'),
					provider: z.literal('fal'),
					model: z.string().min(1).max(160),
					originalPrompt: z.string().min(1).max(4000)
				})
				.strict(),
			z
				.object({
					kind: z.literal('builtin'),
					id: z.string().min(1).max(120)
				})
				.strict()
		]),
		topology: z
			.object({
				id: z.literal('mediapipe-face-mesh-468'),
				version: z.literal(1),
				vertexCount: z.literal(468),
				triangleCount: z.literal(880),
				mappingPath: z.literal(V1_PATHS.faceMapping),
				checksum: sha256Schema
			})
			.strict(),
		renderer: z
			.object({
				kind: z.literal('face-shell-2.5d'),
				faceTexture: z.literal(V1_PATHS.faceTexture),
				material: z
					.object({
						colorSpace: z.literal('srgb'),
						transparent: z.boolean()
					})
					.strict(),
				mouth: z
					.object({
						mode: z.literal('dynamic-polygon-v1'),
						texture: z.literal(V1_PATHS.mouthTexture),
						jawOpenThreshold: z.number().finite().min(0).max(1)
					})
					.strict(),
				headBand: z
					.object({
						ringCount: z.number().int().positive(),
						segmentsPerEdge: z.number().int().positive(),
						atlasWidth: z.number().int().positive().max(PACKAGE_LIMITS.maxImageDimension),
						atlasHeight: z.number().int().positive().max(PACKAGE_LIMITS.maxImageDimension)
					})
					.strict()
					.optional(),
				attachments: z.array(attachmentSchema).max(16)
			})
			.strict(),
		references: z
			.array(referenceImageSchema)
			.min(REFERENCE_POSES.length - OPTIONAL_REFERENCE_POSES.length)
			.max(REFERENCE_POSES.length),
		assets: z
			.array(characterAssetRecordSchema)
			.min((REFERENCE_POSES.length - OPTIONAL_REFERENCE_POSES.length) * 2 + 3)
			.max(63),
		processor: z
			.object({
				name: z.string().min(1).max(120),
				version: z.number().int().positive()
			})
			.strict(),
		metadata: z
			.record(z.string(), jsonValueSchema)
			.refine((value) => Object.keys(value).length <= 64, 'Too many metadata keys')
	})
	.strict()
	.superRefine((manifest, context) => {
		const referencePaths = new Set<string>();
		manifest.references.forEach((reference, index) => {
			const expectedPath = V1_PATHS.reference(reference.pose);
			if (reference.path !== expectedPath) {
				context.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['references', index, 'path'],
					message: `Expected path ${expectedPath}`
				});
			}
			referencePaths.add(reference.path);
		});
		if (referencePaths.size !== manifest.references.length) {
			context.addIssue({
				code: z.ZodIssueCode.custom,
				path: ['references'],
				message: 'Reference paths must be unique'
			});
		}

		const assetsByPath = new Map<string, (typeof manifest.assets)[number]>();
		manifest.assets.forEach((asset, index) => {
			if (assetsByPath.has(asset.path)) {
				context.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['assets', index, 'path'],
					message: 'Asset paths must be unique'
				});
			}
			assetsByPath.set(asset.path, asset);
		});

		const requireAsset = (path: string, mediaType: 'image/png' | 'application/json'): void => {
			const asset = assetsByPath.get(path);
			if (!asset) {
				context.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['assets'],
					message: `Missing required asset ${path}`
				});
			} else if (asset.mediaType !== mediaType) {
				context.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['assets', manifest.assets.indexOf(asset), 'mediaType'],
					message: `${path} must use ${mediaType}`
				});
			}
		};

		const optionalReferences = new Set<string>(OPTIONAL_REFERENCE_POSES);
		for (const reference of manifest.references) {
			requireAsset(reference.path, 'image/png');
			if (!optionalReferences.has(reference.pose)) {
				requireAsset(V1_PATHS.landmarks(reference.pose), 'application/json');
			}
		}
		requireAsset(V1_PATHS.faceTexture, 'image/png');
		requireAsset(V1_PATHS.mouthTexture, 'image/png');
		requireAsset(V1_PATHS.faceMapping, 'application/json');

		const declaredAttachments = new Set(manifest.renderer.attachments.map(({ path }) => path));
		for (const attachment of manifest.renderer.attachments) {
			const asset = assetsByPath.get(attachment.path);
			if (!asset || asset.mediaType !== attachment.mediaType) {
				context.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['renderer', 'attachments'],
					message: `Missing or mismatched attachment asset ${attachment.path}`
				});
			}
		}
		for (const asset of manifest.assets) {
			if (asset.path.startsWith('attachments/') && !declaredAttachments.has(asset.path)) {
				context.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['assets'],
					message: `Undeclared attachment asset ${asset.path}`
				});
			}
		}

		const mapping = assetsByPath.get(manifest.topology.mappingPath);
		if (mapping && mapping.sha256 !== manifest.topology.checksum) {
			context.addIssue({
				code: z.ZodIssueCode.custom,
				path: ['topology', 'checksum'],
				message: 'Topology checksum must match the mapping asset hash'
			});
		}
	});

function issuesFromZod(error: z.ZodError): ManifestIssue[] {
	return error.issues.map((issue) => ({
		path: issue.path.join('.'),
		message: issue.message
	}));
}

export function validateCharacterManifest(input: unknown): ManifestValidationResult {
	if (
		typeof input === 'object' &&
		input !== null &&
		'format' in input &&
		input.format === CHARACTER_FORMAT &&
		'version' in input &&
		typeof input.version === 'number' &&
		Number.isInteger(input.version) &&
		input.version !== CHARACTER_VERSION
	) {
		return {
			status: 'unsupported',
			format: CHARACTER_FORMAT,
			version: input.version,
			supportedVersion: CHARACTER_VERSION
		};
	}

	const parsed = characterManifestV1Schema.safeParse(input);
	if (!parsed.success) {
		return { status: 'corrupt', issues: issuesFromZod(parsed.error) };
	}
	return { status: 'current', manifest: parsed.data as CharacterManifest };
}
