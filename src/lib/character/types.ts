import type { ReferencePose } from './constants';

export type Sha256Digest = `sha256-${string}`;
export type CoreReferencePath = `references/${ReferencePose}.png`;
export type CoreLandmarksPath = `mapping/landmarks/${ReferencePose}.json`;
export type CoreTexturePath = 'textures/face-albedo.png' | 'textures/mouth-interior.png';
export type CoreMappingPath = 'mapping/face-mapping.json' | CoreLandmarksPath;
export type AttachmentPath = `attachments/${string}`;
export type CharacterAssetPath =
	| CoreReferencePath
	| CoreTexturePath
	| CoreMappingPath
	| AttachmentPath;

export type CharacterImageMediaType = 'image/png' | 'image/jpeg' | 'image/webp';
export type CharacterAssetMediaType = CharacterImageMediaType | 'application/json';

export interface ReferenceImage {
	readonly pose: ReferencePose;
	readonly path: CoreReferencePath;
}

export interface CharacterImageAssetRecord {
	readonly path: CharacterAssetPath;
	readonly mediaType: CharacterImageMediaType;
	readonly bytes: number;
	readonly width: number;
	readonly height: number;
	readonly sha256: Sha256Digest;
}

export interface CharacterJsonAssetRecord {
	readonly path: CharacterAssetPath;
	readonly mediaType: 'application/json';
	readonly bytes: number;
	readonly sha256: Sha256Digest;
}

export type CharacterAssetRecord = CharacterImageAssetRecord | CharacterJsonAssetRecord;

export interface CharacterAttachment {
	readonly id: string;
	readonly kind: 'head-silhouette' | 'head-atlas';
	readonly path: AttachmentPath;
	readonly mediaType: CharacterImageMediaType;
}

export interface CharacterManifest {
	readonly format: 'realtime-character-mask';
	readonly version: 1;
	readonly characterId: string;
	readonly displayName: string;
	readonly createdAt: string;
	readonly source:
		| {
				readonly kind: 'fal';
				readonly provider: 'fal';
				readonly model: string;
				readonly originalPrompt: string;
		  }
		| {
				readonly kind: 'builtin';
				readonly id: string;
		  };
	readonly topology: {
		readonly id: 'mediapipe-face-mesh-468';
		readonly version: 1;
		readonly vertexCount: 468;
		readonly triangleCount: 880;
		readonly mappingPath: 'mapping/face-mapping.json';
		/** SHA-256 of the bytes at mappingPath. */
		readonly checksum: Sha256Digest;
	};
	readonly renderer: {
		readonly kind: 'face-shell-2.5d';
		readonly faceTexture: 'textures/face-albedo.png';
		readonly material: {
			readonly colorSpace: 'srgb';
			readonly transparent: boolean;
		};
		readonly mouth: {
			readonly mode: 'dynamic-polygon-v1';
			readonly texture: 'textures/mouth-interior.png';
			readonly jawOpenThreshold: number;
		};
		readonly headBand?: {
			readonly ringCount: number;
			readonly segmentsPerEdge: number;
			readonly atlasWidth: number;
			readonly atlasHeight: number;
		};
		readonly attachments: readonly CharacterAttachment[];
	};
	readonly references: readonly ReferenceImage[];
	readonly assets: readonly CharacterAssetRecord[];
	readonly processor: {
		readonly name: string;
		readonly version: number;
	};
	readonly metadata: Readonly<Record<string, unknown>>;
}

export interface CharacterAssetBase {
	readonly path: CharacterAssetPath;
	readonly bytes: Uint8Array;
	readonly sha256: Sha256Digest;
}

export interface CharacterImageAsset extends CharacterAssetBase {
	readonly mediaType: CharacterImageMediaType;
	readonly width: number;
	readonly height: number;
}

export interface CharacterJsonAsset<T = unknown> extends CharacterAssetBase {
	readonly mediaType: 'application/json';
	readonly value: T;
}

export type CharacterAsset<T = unknown> = CharacterImageAsset | CharacterJsonAsset<T>;

export interface CharacterPackage {
	readonly manifest: CharacterManifest;
	readonly assets: ReadonlyMap<CharacterAssetPath, CharacterAsset>;
}

/** Package-layer assets consumable by a renderer without owning renderer/GPU objects. */
export interface LoadedCharacterAssets {
	readonly faceTexture: CharacterImageAsset;
	readonly mouthInterior: CharacterImageAsset;
	readonly faceMapping: CharacterJsonAsset;
	readonly references: Readonly<Partial<Record<ReferencePose, CharacterImageAsset>>>;
	readonly landmarks: Readonly<Partial<Record<ReferencePose, CharacterJsonAsset>>>;
	readonly attachments: readonly CharacterImageAsset[];
}

export interface LoadedCharacter {
	readonly manifest: CharacterManifest;
	readonly assets: LoadedCharacterAssets;
}

export interface ManifestIssue {
	readonly path: string;
	readonly message: string;
}

export type ManifestValidationResult =
	| { readonly status: 'current'; readonly manifest: CharacterManifest }
	| {
			readonly status: 'unsupported';
			readonly format: 'realtime-character-mask';
			readonly version: number;
			readonly supportedVersion: 1;
	  }
	| { readonly status: 'corrupt'; readonly issues: readonly ManifestIssue[] };

export type CharacterPackageImportResult =
	| {
			readonly status: 'current';
			readonly package: CharacterPackage;
			readonly loaded: LoadedCharacter;
	  }
	| Extract<ManifestValidationResult, { status: 'unsupported' | 'corrupt' }>;
