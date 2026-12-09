import { useQuery } from "@tanstack/react-query";
import type { BreadStats } from "@/lib/breadStats";

export const BREAD_STATS_QUERY_KEY = ["bread-stats"];

/** Public Solidarity Fund stats from /api/stats (the same source bread.coop uses). */
export function useBreadStats() {
	return useQuery({
		queryKey: BREAD_STATS_QUERY_KEY,
		queryFn: async (): Promise<BreadStats> => {
			const res = await fetch("/api/stats");
			// Throw so React Query retries instead of caching an error body.
			if (!res.ok) throw new Error(`/api/stats responded ${res.status}`);
			return res.json();
		},
	});
}
