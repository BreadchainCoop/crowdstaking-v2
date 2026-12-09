export const MARKEE_CACHE_TAG = "markee";

export const MARKEE_ADDRESS = "0x87ce8464f3262cbb23ebeb618622b608bdeeae04" as const;

export type MarkeeData = { message?: string; name?: string };

/** The Markee message as pages render it: cached for a minute, tagged so it can be flushed. */
export const CACHED_MARKEE: RequestInit = {
	next: { revalidate: 60, tags: [MARKEE_CACHE_TAG] },
};

// A slow markee.xyz shouldn't hold up a render or the refresh after a payment.
const MARKEE_TIMEOUT_MS = 5_000;

/** The current Markee message, or null if markee.xyz fails or takes too long. */
export async function fetchMarkee(init: RequestInit): Promise<MarkeeData | null> {
	try {
		const res = await fetch(
			`https://www.markee.xyz/api/embed/${MARKEE_ADDRESS}`,
			{ ...init, signal: AbortSignal.timeout(MARKEE_TIMEOUT_MS) }
		);
		if (!res.ok) return null;
		return (await res.json()) as MarkeeData;
	} catch {
		return null;
	}
}
