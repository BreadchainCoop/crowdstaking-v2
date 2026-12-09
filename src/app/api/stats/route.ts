import { NextResponse } from "next/server";
import { getBreadStats } from "@/lib/breadStats";

// Read on request (cached in @/lib/breadStats), not at build time.
export const dynamic = "force-dynamic";

/**
 * Public Solidarity Fund stats, shared by this app and bread.coop so each
 * number has a single source. Example:
 * { "supporters": 313, "distributed": 67677, "breadSupply": 349980 }
 * A field is null when its source is unavailable.
 */
export async function GET() {
	const stats = await getBreadStats();
	const ok = Object.values(stats).every((v) => v !== null);

	return NextResponse.json(stats, {
		headers: {
			// Public on-chain data, readable from bread.coop.
			"Access-Control-Allow-Origin": "*",
			// Let Netlify's CDN answer repeat requests (and cold starts) for
			// 10 seconds, serving the last copy while it refreshes. Partial
			// results aren't cached at the edge.
			"Netlify-CDN-Cache-Control": ok
				? "public, durable, s-maxage=10, stale-while-revalidate=86400"
				: "no-store",
			"Cache-Control": "public, max-age=0, must-revalidate",
		},
	});
}
