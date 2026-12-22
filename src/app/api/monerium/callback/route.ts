import { NextRequest, NextResponse } from "next/server";
import {
	callbackUrl,
	cookieOptions,
	COOKIE_PATH,
	MONERIUM_CLIENT_ID,
	moneriumFetch,
	PKCE_COOKIE,
	TOKEN_COOKIE,
} from "@/lib/monerium";

export const dynamic = "force-dynamic";

type TokenResponse = { access_token: string; expires_in: number };

/**
 * Monerium sends the user back here. Swap the code for an access token (server
 * side: Monerium's token endpoint doesn't allow browser calls), keep it in an
 * httpOnly cookie and return to the account page.
 */
export async function GET(req: NextRequest) {
	const back = (result: string) => {
		const url = new URL("/profile", req.nextUrl.origin);
		url.searchParams.set("monerium", result);
		const res = NextResponse.redirect(url);
		res.cookies.set(PKCE_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
		return res;
	};

	const code = req.nextUrl.searchParams.get("code");
	const state = req.nextUrl.searchParams.get("state");
	let pending: { state?: string; verifier?: string } = {};
	try {
		pending = JSON.parse(req.cookies.get(PKCE_COOKIE)?.value ?? "{}");
	} catch {
		// treated as a missing login below
	}
	if (!MONERIUM_CLIENT_ID || !code || !state || state !== pending.state || !pending.verifier) {
		return back(req.nextUrl.searchParams.get("error") === "access_denied" ? "cancelled" : "error");
	}

	try {
		const token = await moneriumFetch<TokenResponse>("/auth/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "authorization_code",
				client_id: MONERIUM_CLIENT_ID,
				code,
				code_verifier: pending.verifier,
				redirect_uri: callbackUrl(req.nextUrl.origin),
			}),
		});
		const res = back("connected");
		const maxAge = Math.max(60, Math.min(token.expires_in ?? 3600, 3600) - 30);
		res.cookies.set(TOKEN_COOKIE, token.access_token, cookieOptions(maxAge));
		return res;
	} catch {
		return back("error");
	}
}
