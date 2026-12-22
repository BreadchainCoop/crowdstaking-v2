import { NextRequest, NextResponse } from "next/server";
import {
	callbackUrl,
	cookieOptions,
	MONERIUM_API,
	MONERIUM_CLIENT_ID,
	newPkce,
	PKCE_COOKIE,
} from "@/lib/monerium";

export const dynamic = "force-dynamic";

/** Sends the user to Monerium's sign-in page. */
export async function GET(req: NextRequest) {
	if (!MONERIUM_CLIENT_ID) {
		return NextResponse.json({ error: "Monerium is not configured" }, { status: 404 });
	}
	const { verifier, challenge, state } = newPkce();
	const url = new URL(`${MONERIUM_API}/auth`);
	url.searchParams.set("client_id", MONERIUM_CLIENT_ID);
	url.searchParams.set("redirect_uri", callbackUrl(req.nextUrl.origin));
	url.searchParams.set("code_challenge", challenge);
	url.searchParams.set("code_challenge_method", "S256");
	url.searchParams.set("state", state);

	const res = NextResponse.redirect(url);
	res.cookies.set(PKCE_COOKIE, JSON.stringify({ state, verifier }), cookieOptions(600));
	return res;
}
