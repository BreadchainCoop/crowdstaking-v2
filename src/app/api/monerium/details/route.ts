import { NextRequest, NextResponse } from "next/server";
import { COOKIE_PATH, MoneriumIban, moneriumFetch, TOKEN_COOKIE } from "@/lib/monerium";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

/** The signed-in user's IBANs, read live from Monerium and never stored. */
export async function GET(req: NextRequest) {
	const token = req.cookies.get(TOKEN_COOKIE)?.value;
	if (!token) return NextResponse.json({ connected: false }, { headers: noStore });

	try {
		const data = await moneriumFetch<{ ibans?: MoneriumIban[] }>("/ibans", {
			headers: { Authorization: `Bearer ${token}` },
		});
		const ibans = (data?.ibans ?? []).map(({ iban, bic, name, address, chain }) => ({
			iban,
			bic,
			name,
			address,
			chain,
		}));
		return NextResponse.json({ connected: true, ibans }, { headers: noStore });
	} catch (e) {
		const status = (e as { status?: number }).status;
		if (status === 401 || status === 403) {
			const res = NextResponse.json({ connected: false }, { headers: noStore });
			res.cookies.set(TOKEN_COOKIE, "", { path: COOKIE_PATH, maxAge: 0 });
			return res;
		}
		return NextResponse.json({ error: "Could not reach Monerium" }, { status: 502, headers: noStore });
	}
}
