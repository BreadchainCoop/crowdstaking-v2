"use server";

import { revalidateTag } from "next/cache";
import { MARKEE_CACHE_TAG } from "./markeeCache";

// Server actions are public endpoints, so anyone could call this in a loop
// and make every render fetch from markee.xyz. A new message only needs one
// flush, so flushes closer together than this are skipped. The limit is per
// server instance, which still caps a loop to a handful of flushes a minute.
const MIN_INTERVAL_MS = 10_000;
let lastRevalidatedAt = 0;

/** Drops the cached Markee message so the next render fetches the new one. */
export async function revalidateMarkee() {
	const now = Date.now();
	if (now - lastRevalidatedAt < MIN_INTERVAL_MS) return;
	lastRevalidatedAt = now;
	revalidateTag(MARKEE_CACHE_TAG);
}
