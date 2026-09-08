import {
	BlobReader,
	BlobWriter,
	TextReader,
	Uint8ArrayReader,
	Uint8ArrayWriter,
	ZipReader,
	ZipWriter,
	type EntryGetDataOptions,
	type FileEntry,
	type ZipReaderConstructorOptions
} from '@zip.js/zip.js';

import { PACKAGE_LIMITS, V1_PATHS } from '../character/constants';
import type {
	CharacterPackage,
	CharacterPackageImportResult,
	ManifestIssue
} from '../character/types';
import { isSafeArchivePath } from './paths';
import { validateCharacterPackage } from './validate';

type HardenedReaderOptions = ZipReaderConstructorOptions & {
	checkAmbiguity?: boolean;
	checkCrc32?: boolean;
	checkLocalDirectory?: boolean;
	strictness?: 'strict';
};

type HardenedEntryOptions = EntryGetDataOptions & {
	checkAmbiguity?: boolean;
	checkCrc32?: boolean;
	checkLocalDirectory?: boolean;
	strictness?: 'strict';
};

const readerOptions: HardenedReaderOptions = {
	checkSignature: true,
	checkCrc32: true,
	checkOverlappingEntry: true,
	checkAmbiguity: true,
	checkLocalDirectory: true,
	strictness: 'strict',
	extractPrependedData: true,
	extractAppendedData: true,
	useWebWorkers: false
};

const entryOptions: HardenedEntryOptions = {
	checkSignature: true,
	checkCrc32: true,
	checkOverlappingEntry: true,
	checkAmbiguity: true,
	checkLocalDirectory: true,
	strictness: 'strict',
	useWebWorkers: false
};

function asBlob(input: Blob | Uint8Array): Blob {
	return input instanceof Blob
		? input
		: new Blob([new Uint8Array(input)], { type: 'application/zip' });
}

function corrupt(path: string, message: string): CharacterPackageImportResult {
	return { status: 'corrupt', issues: [{ path, message }] };
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : 'Unknown ZIP processing error';
}

function isLink(unixMode: number | undefined): boolean {
	return unixMode !== undefined && (unixMode & 0o170000) === 0o120000;
}

async function readEntry(
	entry: FileEntry,
	maxBytes: number,
	actualTotal: { bytes: number }
): Promise<Uint8Array> {
	const data = await entry.getData(new Uint8ArrayWriter(), {
		...entryOptions,
		onprogress(progress) {
			if (progress > maxBytes) throw new Error(`${entry.filename} exceeds its extraction limit`);
		}
	});
	if (data.byteLength > maxBytes) throw new Error(`${entry.filename} exceeds its extraction limit`);
	actualTotal.bytes += data.byteLength;
	if (actualTotal.bytes > PACKAGE_LIMITS.maxUncompressedBytes) {
		throw new Error('Archive exceeds the actual uncompressed size limit');
	}
	return data;
}

export async function importCharacterZip(
	input: Blob | Uint8Array
): Promise<CharacterPackageImportResult> {
	const blob = asBlob(input);
	if (blob.size > PACKAGE_LIMITS.maxCompressedBytes) {
		return corrupt('archive', 'Archive exceeds the 80MB compressed size limit');
	}
	if (blob.size === 0) return corrupt('archive', 'Archive is empty');

	const reader = new ZipReader(new BlobReader(blob), readerOptions);
	try {
		const entries = await reader.getEntries();
		if (entries.length > PACKAGE_LIMITS.maxEntries) {
			return corrupt('archive', 'Archive exceeds the 64-entry limit');
		}
		if (reader.prependedData?.byteLength || reader.appendedData?.byteLength) {
			return corrupt('archive', 'Prepended or appended archive data is not allowed');
		}

		const seen = new Set<string>();
		let declaredCompressed = 0;
		let declaredUncompressed = 0;
		for (const entry of entries) {
			if (!isSafeArchivePath(entry.filename, entry.directory)) {
				return corrupt(entry.filename, 'ZIP path is not allowed by the v1 package format');
			}
			const collisionKey = entry.filename.replace(/\/+$/, '').toLowerCase();
			if (seen.has(collisionKey)) return corrupt(entry.filename, 'Duplicate ZIP path');
			seen.add(collisionKey);
			if (entry.encrypted) return corrupt(entry.filename, 'Encrypted ZIP entries are not allowed');
			if (entry.executable)
				return corrupt(entry.filename, 'Executable ZIP entries are not allowed');
			if (isLink(entry.unixMode)) return corrupt(entry.filename, 'Symbolic links are not allowed');
			if (!entry.directory && entry.compressionMethod !== 0 && entry.compressionMethod !== 8) {
				return corrupt(entry.filename, 'Unsupported ZIP compression method');
			}
			if (entry.uncompressedSize > PACKAGE_LIMITS.maxEntryBytes) {
				return corrupt(entry.filename, 'ZIP entry exceeds the 32MB uncompressed limit');
			}
			declaredCompressed += entry.compressedSize;
			declaredUncompressed += entry.uncompressedSize;
		}
		if (declaredCompressed > PACKAGE_LIMITS.maxCompressedBytes) {
			return corrupt('archive', 'Declared compressed data exceeds 80MB');
		}
		if (declaredUncompressed > PACKAGE_LIMITS.maxUncompressedBytes) {
			return corrupt('archive', 'Declared uncompressed data exceeds 160MB');
		}

		const manifestEntry = entries.find(
			(entry) => !entry.directory && entry.filename === V1_PATHS.manifest
		);
		if (!manifestEntry || manifestEntry.directory) {
			return corrupt(V1_PATHS.manifest, 'Archive must contain one root manifest.json');
		}

		const actualTotal = { bytes: 0 };
		const manifestBytes = await readEntry(
			manifestEntry,
			PACKAGE_LIMITS.maxManifestBytes,
			actualTotal
		);
		let manifestInput: unknown;
		try {
			manifestInput = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes));
		} catch {
			return corrupt(V1_PATHS.manifest, 'Manifest is not valid UTF-8 JSON');
		}

		// This preserves the unsupported/current/corrupt distinction without extracting large assets.
		const initialValidation = await validateCharacterPackage(manifestInput, new Map());
		if (initialValidation.status === 'unsupported') return initialValidation;
		// A valid manifest will report only the intentionally absent assets at this point.
		if (
			initialValidation.status === 'corrupt' &&
			initialValidation.issues.some((issue) => issue.path !== 'assets')
		) {
			return initialValidation;
		}

		const rawAssets = new Map<string, Uint8Array>();
		for (const entry of entries) {
			if (entry.directory || entry.filename === V1_PATHS.manifest) continue;
			const bytes = await readEntry(entry, PACKAGE_LIMITS.maxEntryBytes, actualTotal);
			rawAssets.set(entry.filename, bytes);
		}
		return await validateCharacterPackage(manifestInput, rawAssets);
	} catch (error) {
		return corrupt('archive', errorMessage(error));
	} finally {
		try {
			await reader.close();
		} catch {
			// The validation result is more useful than a secondary close failure.
		}
	}
}

export async function exportCharacterZip(characterPackage: CharacterPackage): Promise<Blob> {
	const rawAssets = new Map<string, Uint8Array>(
		Array.from(characterPackage.assets, ([path, asset]) => [path, asset.bytes])
	);
	const validated = await validateCharacterPackage(characterPackage.manifest, rawAssets);
	if (validated.status !== 'current') {
		const issues: readonly ManifestIssue[] =
			validated.status === 'corrupt'
				? validated.issues
				: [{ path: 'version', message: `Unsupported version ${validated.version}` }];
		throw new Error(issues.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
	}

	const manifestText = `${JSON.stringify(validated.package.manifest, null, 2)}\n`;
	const manifestBytes = new TextEncoder().encode(manifestText).byteLength;
	if (manifestBytes > PACKAGE_LIMITS.maxManifestBytes) {
		throw new Error('Manifest exceeds the 1MB size limit');
	}
	const assetBytes = Array.from(validated.package.assets.values()).reduce(
		(total, asset) => total + asset.bytes.byteLength,
		0
	);
	if (assetBytes + manifestBytes > PACKAGE_LIMITS.maxUncompressedBytes) {
		throw new Error('Export exceeds the 160MB uncompressed size limit');
	}

	const output = new BlobWriter('application/zip');
	const writer = new ZipWriter(output, { useWebWorkers: false });
	const stableDate = new Date('2000-01-01T00:00:00.000Z');
	await writer.add(V1_PATHS.manifest, new TextReader(manifestText), {
		level: 6,
		lastModDate: stableDate
	});
	for (const [path, asset] of [...validated.package.assets].sort(([left], [right]) =>
		left.localeCompare(right)
	)) {
		await writer.add(path, new Uint8ArrayReader(new Uint8Array(asset.bytes)), {
			level: 6,
			lastModDate: stableDate
		});
	}
	const blob = await writer.close();
	if (blob.size > PACKAGE_LIMITS.maxCompressedBytes) {
		throw new Error('Exported archive exceeds the 80MB compressed size limit');
	}
	return blob;
}
