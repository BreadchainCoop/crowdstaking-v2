import { NextResponse } from "next/server";
import { getBreadStats } from "@/lib/breadStats";

// Read on request (cached in getBreadStats), not at build time.
export const dynamic = "force-dynamic";

export async function GET() {
	try {
		const { backers } = await getBreadStats();
		return NextResponse.json({ value: backers });
	} catch (error) {
		console.error("Failed to read BREAD stats from Gnosis", error);
		return NextResponse.json(
			{ error: "Failed to read on-chain data" },
			{ status: 502 }
		);
	}
}
