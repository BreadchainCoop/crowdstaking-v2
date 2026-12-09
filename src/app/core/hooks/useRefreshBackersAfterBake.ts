import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BREAD_STATS_QUERY_KEY } from "./useBreadStats";

// New supporters can take up to ~20 seconds to show in /api/stats: 10 on the
// server (see @/lib/breadStats) plus 10 in the CDN. Wait a little longer.
const SERVER_REFRESH_MS = 21_000;

/**
 * Returns a function to call once a bake is confirmed, so the baker sees
 * the Supporters count include them without reloading the page.
 */
export function useRefreshBackersAfterBake() {
	const queryClient = useQueryClient();

	return useCallback(() => {
		setTimeout(() => {
			queryClient.invalidateQueries({ queryKey: BREAD_STATS_QUERY_KEY });
		}, SERVER_REFRESH_MS);
	}, [queryClient]);
}
