import { NextResponse } from "next/server";
import { COOKIE_PATH, TOKEN_COOKIE } from "@/lib/monerium";

export const dynamic = "force-dynamic";

/** Forgets the Monerium sign-in. */
export async function POST() {
	const res = NextResponse.json({ connected: false });
	res.cookies.set(TOKEN_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
	return res;
}
