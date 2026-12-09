import { unstable_cache } from "next/cache";
import {
	createPublicClient,
	http,
	parseAbiItem,
	formatUnits,
	zeroAddress,
} from "viem";
import { gnosis } from "viem/chains";

import { ERC20_ABI } from "@/abi";
import { BREAD_ADDRESS, SUBGRAPH_QUERY_URL } from "@/constants";

// Block the BREAD token was deployed at; no logs exist before it.
const BREAD_DEPLOY_BLOCK = BigInt(32842788);

// A public Gnosis RPC that serves full-history eth_getLogs in one request.
// Many paid RPCs (e.g. QuikNode) cap the block range, so this is separate
// from the app's wallet RPC and can be overridden per environment.
const RPC_URL = process.env.GNOSIS_LOGS_RPC_URL || "https://rpc.gnosischain.com";

const TRANSFER = parseAbiItem(
	"event Transfer(address indexed from, address indexed to, uint256 value)"
);
const CLAIMED_YIELD = parseAbiItem("event ClaimedYield(uint256 amount)");

const client = createPublicClient({ chain: gnosis, transport: http(RPC_URL) });

/**
 * Unique addresses that minted BREAD between two blocks (inclusive).
 *
 * claimYield() mints the yield to the distributor in the same transaction
 * as ClaimedYield; those mints aren't supporters baking BREAD, so they're
 * left out.
 */
async function readBackers(fromBlock: bigint, toBlock: bigint) {
	const [mints, claims] = await Promise.all([
		client.getLogs({
			address: BREAD_ADDRESS,
			event: TRANSFER,
			args: { from: zeroAddress },
			fromBlock,
			toBlock,
		}),
		client.getLogs({
			address: BREAD_ADDRESS,
			event: CLAIMED_YIELD,
			fromBlock,
			toBlock,
		}),
	]);

	const claimTxs = new Set(claims.map((log) => log.transactionHash));
	const backers = new Set(
		mints
			.filter((log) => !claimTxs.has(log.transactionHash))
			.map((log) => log.args.to!.toLowerCase())
	);
	return Array.from(backers);
}

// The full history takes a few seconds to scan, so it's cached for an hour.
// It records the block it scanned up to so newer blocks can be read cheaply
// on top. The cache JSON-serialises values, hence the block as a string.
const getBackersHistory = unstable_cache(
	async () => {
		const toBlock = await client.getBlockNumber();
		const backers = await readBackers(BREAD_DEPLOY_BLOCK, toBlock);
		return { toBlock: toBlock.toString(), backers };
	},
	["bread-backers-history"],
	{ revalidate: 3600 }
);

// Supporters join whenever someone bakes, so blocks after the hourly scan
// are read on top of it. That range is small, so it's cheap to refresh
// every 10 seconds.
const getBackersSince = unstable_cache(
	async (fromBlock: string) => {
		const latest = await client.getBlockNumber();
		const from = BigInt(fromBlock);
		if (latest < from) return [];
		return readBackers(from, latest);
	},
	["bread-backers-since"],
	{ revalidate: 10 }
);

/** Unique addresses that have baked (minted) BREAD, up to ~10 seconds old. */
export async function getBackersCount(): Promise<number> {
	const history = await getBackersHistory();
	const recent = await getBackersSince(
		(BigInt(history.toBlock) + BigInt(1)).toString()
	);
	return new Set(history.backers.concat(recent)).size;
}

/**
 * Total BREAD (= USD) paid out to projects since launch. Same subgraph and
 * entity as the governance page's distribution history (useDistributions),
 * so both always agree. Distributions are monthly; refreshed hourly.
 */
export const getTotalDistributed = unstable_cache(
	async (): Promise<number> => {
		const res = await fetch(SUBGRAPH_QUERY_URL, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUBGRAPH_API_KEY}`,
			},
			body: JSON.stringify({
				query: "{ yieldDistributeds(first: 1000) { yield } }",
			}),
			cache: "no-store",
		});
		if (!res.ok) throw new Error(`Subgraph responded ${res.status}`);
		const body = (await res.json()) as {
			data?: { yieldDistributeds: Array<{ yield: string }> };
			errors?: Array<{ message: string }>;
		};
		if (!body.data) {
			throw new Error(`Subgraph error: ${body.errors?.[0]?.message ?? "no data"}`);
		}
		const total = body.data.yieldDistributeds.reduce(
			(sum, d) => sum + BigInt(d.yield),
			BigInt(0)
		);
		return Math.floor(Number(formatUnits(total, 18)));
	},
	["bread-total-distributed"],
	{ revalidate: 3600 }
);

/** BREAD in existence (its total supply), refreshed every minute. */
export const getBreadSupply = unstable_cache(
	async (): Promise<number> => {
		const supply = await client.readContract({
			address: BREAD_ADDRESS,
			abi: ERC20_ABI,
			functionName: "totalSupply",
		});
		return Math.floor(Number(formatUnits(supply as bigint, 18)));
	},
	["bread-supply"],
	{ revalidate: 60 }
);

export type BreadStats = {
	/** Unique addresses that have baked BREAD. */
	supporters: number | null;
	/** Total BREAD (= USD) distributed to projects since launch. */
	distributed: number | null;
	/** BREAD in existence (total supply). */
	breadSupply: number | null;
};

/**
 * All public Solidarity Fund stats in one place. A source that fails comes
 * back as null rather than failing the rest; callers show a fallback.
 */
export async function getBreadStats(): Promise<BreadStats> {
	const [supporters, distributed, breadSupply] = await Promise.allSettled([
		getBackersCount(),
		getTotalDistributed(),
		getBreadSupply(),
	]);
	const value = (r: PromiseSettledResult<number>) => {
		if (r.status === "fulfilled") return r.value;
		console.error("Failed to read a BREAD stat", r.reason);
		return null;
	};
	return {
		supporters: value(supporters),
		distributed: value(distributed),
		breadSupply: value(breadSupply),
	};
}
