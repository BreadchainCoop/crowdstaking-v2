import { unstable_cache } from "next/cache";
import {
	createPublicClient,
	http,
	parseAbiItem,
	zeroAddress,
} from "viem";
import { gnosis } from "viem/chains";

import { BREAD_ADDRESS } from "@/constants";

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
