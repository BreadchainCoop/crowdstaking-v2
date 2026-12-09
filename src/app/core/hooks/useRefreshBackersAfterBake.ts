import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

// The server reads new supporters every 10 seconds (see @/lib/breadStats),
// so wait a little longer than that before refetching the count.
const SERVER_REFRESH_MS = 11_000;

/**
 * Returns a function to call once a bake is confirmed, so the baker sees
 * the Supporters count include them without reloading the page.
 */
export function useRefreshBackersAfterBake() {
	const queryClient = useQueryClient();

	return useCallback(() => {
		setTimeout(() => {
			queryClient.invalidateQueries({ queryKey: ["bread-backers"] });
		}, SERVER_REFRESH_MS);
	}, [queryClient]);
}
