"use server";

import { revalidateTag } from "next/cache";
import { CACHED_MARKEE, MARKEE_CACHE_TAG, fetchMarkee } from "./markeeCache";

/**
 * Drops the cached Markee message so the next render fetches the new one.
 *
 * Server actions are public endpoints, so this only flushes when Markee is
 * actually serving a different message than the cached one. Calling it in
 * a loop can't keep the cache empty and push every render to markee.xyz.
 *
 * Both reads time out after a few seconds (see fetchMarkee). If the fresh
 * read fails, the cached message stays: flushing then would let anyone
 * empty the cache for every visitor while markee.xyz is down, and the
 * next render would hit the same failing markee.xyz anyway. The message
 * still refreshes on the normal 60-second revalidate.
 */
export async function revalidateMarkee() {
	const [cached, latest] = await Promise.all([
		fetchMarkee(CACHED_MARKEE),
		fetchMarkee({ cache: "no-store" }),
	]);
	// markee.xyz failed or timed out: keep the cached message rather than
	// let anyone empty the cache while Markee is down.
	if (latest === null) return;
	if (latest.message === cached?.message && latest.name === cached?.name) {
		return;
	}
	revalidateTag(MARKEE_CACHE_TAG);
}
