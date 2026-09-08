import {
	jobKindSchema,
	referencePoseSchema,
	type JobKind,
	type ReferencePose
} from '$lib/api/contracts';
import { ApiException } from './errors';

export interface JobTokenPayload {
	v: 1;
	requestId: string;
	model: string;
	kind: JobKind;
	pose?: ReferencePose;
	iat: number;
	exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function decodeBase64Url(value: string): Uint8Array {
	const padded = value
		.replaceAll('-', '+')
		.replaceAll('_', '/')
		.padEnd(Math.ceil(value.length / 4) * 4, '=');
	try {
		const binary = atob(padded);
		return Uint8Array.from(binary, (character) => character.charCodeAt(0));
	} catch {
		throw invalidToken();
	}
}

async function hmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

function invalidToken(): ApiException {
	return new ApiException(401, 'UNAUTHORIZED', 'The job token is invalid or expired.');
}

export async function signJobToken(
	payload: Omit<JobTokenPayload, 'v' | 'iat' | 'exp'>,
	secret: string,
	ttlSeconds = 60 * 60 * 24
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const complete: JobTokenPayload = {
		v: 1,
		...payload,
		iat: now,
		exp: now + ttlSeconds
	};
	const encodedPayload = encodeBase64Url(encoder.encode(JSON.stringify(complete)));
	const signature = await crypto.subtle.sign(
		'HMAC',
		await hmacKey(secret),
		encoder.encode(encodedPayload)
	);
	return `${encodedPayload}.${encodeBase64Url(new Uint8Array(signature))}`;
}

export async function verifyJobToken(token: string, secret: string): Promise<JobTokenPayload> {
	const [encodedPayload, encodedSignature, extra] = token.split('.');
	if (!encodedPayload || !encodedSignature || extra) throw invalidToken();

	const validSignature = await crypto.subtle.verify(
		'HMAC',
		await hmacKey(secret),
		Uint8Array.from(decodeBase64Url(encodedSignature)).buffer,
		Uint8Array.from(encoder.encode(encodedPayload)).buffer
	);
	if (!validSignature) throw invalidToken();

	let value: unknown;
	try {
		value = JSON.parse(decoder.decode(decodeBase64Url(encodedPayload)));
	} catch {
		throw invalidToken();
	}

	if (!isPayload(value) || value.exp <= Math.floor(Date.now() / 1000)) throw invalidToken();
	return value;
}

function isPayload(value: unknown): value is JobTokenPayload {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Record<string, unknown>;
	return (
		candidate.v === 1 &&
		typeof candidate.requestId === 'string' &&
		candidate.requestId.length > 0 &&
		typeof candidate.model === 'string' &&
		candidate.model.length > 0 &&
		jobKindSchema.safeParse(candidate.kind).success &&
		(candidate.pose === undefined || referencePoseSchema.safeParse(candidate.pose).success) &&
		typeof candidate.iat === 'number' &&
		typeof candidate.exp === 'number'
	);
}
