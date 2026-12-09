import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BreadStats } from "@/lib/breadStats";
import { BREAD_STATS_QUERY_KEY } from "./useBreadStats";

// New supporters take at least ~20 seconds to show in /api/stats: 10 on the
// server (see @/lib/breadStats) plus 10 in the CDN. Both layers serve their
// stale copy to the first request after it expires and refresh in the
// background, so one refetch often still gets the old count. Refetch a few
// times, from the time of the bake, until the count changes.
const REFETCH_AT_MS = [21_000, 32_000, 45_000, 60_000];

/**
 * Returns a function to call once a bake is confirmed, so the baker sees
 * the Supporters count include them without reloading the page.
 */
export function useRefreshBackersAfterBake() {
	const queryClient = useQueryClient();

	return useCallback(() => {
		const supporters = () =>
			queryClient.getQueryData<BreadStats>(BREAD_STATS_QUERY_KEY)
				?.supporters;
		const before = supporters();

		// A baker who had already baked doesn't change the count, so this
		// stops after the last attempt either way.
		const refetch = (attempt: number) => {
			if (attempt >= REFETCH_AT_MS.length) return;
			const wait =
				REFETCH_AT_MS[attempt] - (REFETCH_AT_MS[attempt - 1] ?? 0);

			setTimeout(async () => {
				await queryClient.invalidateQueries({
					queryKey: BREAD_STATS_QUERY_KEY,
				});
				const after = supporters();
				if (after == null || after === before) refetch(attempt + 1);
			}, wait);
		};

		refetch(0);
	}, [queryClient]);
}
