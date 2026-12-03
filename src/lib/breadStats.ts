import { unstable_cache } from "next/cache";
import {
	createPublicClient,
	http,
	parseAbiItem,
	formatUnits,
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

export type BreadStats = {
	/** Unique addresses that have baked (minted) BREAD. */
	backers: number;
	/** Total yield claimed from the BREAD contract for distribution, in BREAD (= USD). */
	distributed: number;
};

async function fetchBreadStats(): Promise<BreadStats> {
	const client = createPublicClient({ chain: gnosis, transport: http(RPC_URL) });

	const [mints, claims] = await Promise.all([
		client.getLogs({
			address: BREAD_ADDRESS,
			event: TRANSFER,
			args: { from: zeroAddress },
			fromBlock: BREAD_DEPLOY_BLOCK,
		}),
		client.getLogs({
			address: BREAD_ADDRESS,
			event: CLAIMED_YIELD,
			fromBlock: BREAD_DEPLOY_BLOCK,
		}),
	]);

	// claimYield() mints the yield to the distributor in the same transaction
	// as ClaimedYield; those mints aren't supporters baking BREAD.
	const claimTxs = new Set(claims.map((log) => log.transactionHash));
	const backers = new Set(
		mints
			.filter((log) => !claimTxs.has(log.transactionHash))
			.map((log) => log.args.to!.toLowerCase())
	);

	const distributedWei = claims.reduce((sum, log) => sum + log.args.amount!, BigInt(0));

	return {
		backers: backers.size,
		distributed: Math.floor(Number(formatUnits(distributedWei, 18))),
	};
}

// Scanning the full log history takes a few seconds, so share one result
// across requests and refresh it hourly. Errors aren't cached.
export const getBreadStats = unstable_cache(fetchBreadStats, ["bread-stats"], {
	revalidate: 3600,
});
