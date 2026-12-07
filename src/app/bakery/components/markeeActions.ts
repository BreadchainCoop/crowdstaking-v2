"use server";

import { revalidateTag } from "next/cache";
import { MARKEE_CACHE_TAG } from "./markeeCache";

/** Drops the cached Markee message so the next render fetches the new one. */
export async function revalidateMarkee() {
	revalidateTag(MARKEE_CACHE_TAG);
}
