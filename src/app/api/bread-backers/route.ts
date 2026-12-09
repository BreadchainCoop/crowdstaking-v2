import { NextResponse } from "next/server";
import { getBackersCount } from "@/lib/breadStats";

// Read on request (cached in @/lib/breadStats), not at build time.
export const dynamic = "force-dynamic";

export async function GET() {
	try {
		return NextResponse.json({ value: await getBackersCount() });
	} catch (error) {
		console.error("Failed to read BREAD stats from Gnosis", error);
		return NextResponse.json(
			{ error: "Failed to read on-chain data" },
			{ status: 502 }
		);
	}
}
