import { createHash, randomBytes } from "crypto";

/**
 * Server-side helpers for reading a user's Monerium IBAN through Monerium's
 * OAuth (authorization code + PKCE) flow. The code exchange needs no client
 * secret, so the only configuration is the public client ID.
 *
 * Nothing is stored on our side: the short-lived access token lives in an
 * httpOnly cookie scoped to /api/monerium and expires with the token.
 */
export const MONERIUM_API = process.env.MONERIUM_API_BASE || "https://api.monerium.app";
export const MONERIUM_CLIENT_ID = process.env.MONERIUM_CLIENT_ID;

export const PKCE_COOKIE = "monerium_pkce";
export const TOKEN_COOKIE = "monerium_token";
export const COOKIE_PATH = "/api/monerium";

const API_HEADERS = { Accept: "application/vnd.monerium.api-v2+json" };

export const cookieOptions = (maxAge: number) => ({
	httpOnly: true,
	secure: process.env.NODE_ENV === "production",
	sameSite: "lax" as const,
	path: COOKIE_PATH,
	maxAge,
});

const base64url = (buf: Buffer) =>
	buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function newPkce() {
	const verifier = base64url(randomBytes(48));
	const challenge = base64url(createHash("sha256").update(verifier).digest());
	const state = base64url(randomBytes(16));
	return { verifier, challenge, state };
}

export const callbackUrl = (origin: string) => `${origin}${COOKIE_PATH}/callback`;

export async function moneriumFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
	const res = await fetch(`${MONERIUM_API}${path}`, {
		...init,
		headers: { ...API_HEADERS, ...init.headers },
		cache: "no-store",
	});
	const text = await res.text();
	if (!res.ok) {
		throw Object.assign(new Error(`Monerium ${path} returned ${res.status}`), {
			status: res.status,
		});
	}
	return (text ? JSON.parse(text) : null) as T;
}

export type MoneriumIban = {
	iban: string;
	bic?: string;
	name?: string;
	address?: string;
	chain?: string;
};
