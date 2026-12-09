import { NextResponse } from "next/server";
import { getBreadStats } from "@/lib/breadStats";

// Read on request (cached in @/lib/breadStats), not at build time.
export const dynamic = "force-dynamic";

/**
 * Deprecated: use /api/stats. Kept for consumers of the old Dune-backed
 * route, in its { "_col0": number } shape.
 */
export async function GET() {
	const { distributed } = await getBreadStats();
	if (distributed === null) {
		return NextResponse.json(
			{ error: "Failed to read distributed BREAD" },
			{ status: 502 }
		);
	}
	return NextResponse.json({ _col0: distributed });
}
