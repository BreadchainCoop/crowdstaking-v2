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
 * read fails, the change can't be ruled out, so the cache is flushed
 * anyway rather than leaving a paying user on the old message.
 */
export async function revalidateMarkee() {
	const [cached, latest] = await Promise.all([
		fetchMarkee(CACHED_MARKEE),
		fetchMarkee({ cache: "no-store" }),
	]);
	const unchanged =
		latest !== null &&
		latest.message === cached?.message &&
		latest.name === cached?.name;
	if (unchanged) return;
	revalidateTag(MARKEE_CACHE_TAG);
}
