import { Address, parseAbi } from "viem";

import { BREAD_ADDRESS } from "@/constants";

/**
 * Card auto top-up: keeps a Rebind (Gnosis Pay) card funded from BREAD.
 *
 * The user approves BREAD for the BreadCardTopUp contract and saves a rule
 * ("keep my card at €X"). A keeper checks every 5 minutes; when the card's EURe
 * balance drops below the amount, the contract turns BREAD into EURe on Curve
 * and sends it to the card. Every rule is enforced onchain, so the keeper can
 * only trigger refills the user agreed to.
 *
 * Contract, keeper and audit notes: https://github.com/BreadchainCoop/bread-gnosis-pay
 */

export const CARD_TOP_UP_CHAIN_ID = 100;

/** BreadCardTopUp v2 on Gnosis Chain (no owner, source verified on Sourcify). */
export const CARD_TOP_UP_ADDRESS: Address =
	"0xF2493cad967dd8Db39D6eA3EE34cd415E751E2F0";

/** Monerium EURe v2, the token Rebind / Gnosis Pay cards spend. */
export const EURE_ADDRESS: Address =
	"0x420CA0f9B9b604cE0fd9C18EF134C705e5Fa3430";

/**
 * Token and pool contracts a "card" must never be: EURe sent there would be
 * stuck. The contract rejects these too; checking here gives a clear message.
 */
export const NOT_CARD_ADDRESSES = [
	CARD_TOP_UP_ADDRESS,
	BREAD_ADDRESS,
	EURE_ADDRESS,
	"0xcB444e90D8198415266c6a2724b7900fb12FC56E", // EURe v1
	"0xe91D153E0b41518A2Ce8Dd3D7944Fa863463a97d", // WXDAI
	"0x1337BedC9D22ecbe766dF105c9623922A27963EC", // x3CRV
	"0x7f90122BF0700F9E7e1F688fe926940E8839F353", // Curve 3pool
	"0x056C6C5e684CeC248635eD86033378Cc444459B0", // Curve EURe pool
	"0xf3D8F3dE71657D342db60dd714c8a2aE37Eac6B4", // Curve BREAD pool
].map((a) => a.toLowerCase());

/** Consumer defaults, matching the reviewed standalone page. */
export const CARD_TOP_UP_DEFAULTS = {
	/** Refill target sits 0.1% above the amount, so after ~0.01% swap cost the
	 *  card ends at or just above it rather than a hair below. */
	cushionBps: BigInt(10),
	/** Contract minimum: at most one refill an hour. */
	minIntervalSeconds: 3600,
	/** Contract minimum. Real swap cost is ~0.01%; anything looser is margin a
	 *  front-runner can take. */
	slippageBps: 30,
	/** Per-refill cap: a full refill from €0, plus 25% for EUR/USD moves. */
	capHeadroomPct: BigInt(125),
} as const;

/** Rules saved with the earlier 0.5% cushion still count as "keep at X". */
const KEEP_MODE_CUSHIONS_BPS = [CARD_TOP_UP_DEFAULTS.cushionBps, BigInt(50)];

export const AMOUNT_PRESETS = [50, 100, 200, 500];

export const cardTopUpAbi = parseAbi([
	"function configs(address) view returns (address card, uint96 threshold, uint96 target, uint96 maxBreadPerTopUp, uint32 minInterval, uint16 maxSlippageBps, uint40 lastTopUp)",
	"function setConfig(address card, uint96 threshold, uint96 target, uint96 maxBreadPerTopUp, uint32 minInterval, uint16 maxSlippageBps)",
	"function clearConfig()",
	"function preview(address user) view returns (uint8 status, uint256 breadIn, uint256 minEureOut)",
	"function oracleEurePerXdai() view returns (uint256)",
]);

export const safeOwnersAbi = parseAbi([
	"function getOwners() view returns (address[])",
]);

/** Mirrors `BreadCardTopUp.Status`. */
export enum TopUpStatus {
	Ready = 0,
	NotConfigured = 1,
	AboveThreshold = 2,
	CoolingDown = 3,
	NoBreadAvailable = 4,
}

const BPS = BigInt(10_000);
const WAD = BigInt("1000000000000000000");

export const withCushion = (amount: bigint) =>
	(amount * (BPS + CARD_TOP_UP_DEFAULTS.cushionBps)) / BPS;

export const isKeepMode = (threshold: bigint, target: bigint) =>
	KEEP_MODE_CUSHIONS_BPS.some(
		(bps) => target === (threshold * (BPS + bps)) / BPS
	);

/** BREAD needed for `eure` EURe at the contract's oracle rate (rounded up). */
export const breadForEure = (eure: bigint, eurePerBread: bigint) =>
	eurePerBread > BigInt(0) ? (eure * WAD + eurePerBread - BigInt(1)) / eurePerBread : BigInt(0);

/** The `setConfig` arguments for "keep my card at `amount` EURe". */
export function buildKeepRule(
	card: Address,
	amount: bigint,
	eurePerBread: bigint
) {
	const target = withCushion(amount);
	const fullRefill = breadForEure(target, eurePerBread);
	const minBread = WAD; // contract minimum per refill
	let maxBread = (fullRefill * CARD_TOP_UP_DEFAULTS.capHeadroomPct) / BigInt(100);
	if (maxBread < minBread) maxBread = minBread;
	return [
		card,
		amount,
		target,
		maxBread,
		CARD_TOP_UP_DEFAULTS.minIntervalSeconds,
		CARD_TOP_UP_DEFAULTS.slippageBps,
	] as const;
}
