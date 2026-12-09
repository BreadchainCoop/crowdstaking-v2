"use server";

import { revalidateTag } from "next/cache";
import { CACHED_MARKEE, MARKEE_CACHE_TAG, fetchMarkee } from "./markeeCache";

/**
 * Drops the cached Markee message so the next render fetches the new one.
 *
 * Server actions are public endpoints, so this only flushes when Markee is
 * actually serving a different message than the cached one. Calling it in
 * a loop can't keep the cache empty and push every render to markee.xyz.
 */
export async function revalidateMarkee() {
	const [cached, latest] = await Promise.all([
		fetchMarkee(CACHED_MARKEE),
		fetchMarkee({ cache: "no-store" }),
	]);
	if (!latest) return;
	if (latest.message === cached?.message && latest.name === cached?.name) {
		return;
	}
	revalidateTag(MARKEE_CACHE_TAG);
}
