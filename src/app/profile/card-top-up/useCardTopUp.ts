"use client";

import { useCallback, useMemo, useState } from "react";
import {
	Address,
	encodeFunctionData,
	getAddress,
	Hex,
	isAddress,
	maxUint256,
} from "viem";
import { usePublicClient, useReadContracts, useSendTransaction } from "wagmi";
import { useWallets } from "@privy-io/react-auth";

import { ERC20_ABI } from "@/abi";
import { BREAD_ADDRESS } from "@/constants";
import { publicConfig } from "@/app/core/hooks/WagmiProvider/config/publicConfig";
import { useSponsoredTx } from "@/app/core/hooks/useSponsoredTx";
import { useConnectedUser } from "@/app/core/hooks/useConnectedUser";
import {
	buildKeepRule,
	CARD_TOP_UP_ADDRESS,
	CARD_TOP_UP_CHAIN_ID,
	cardTopUpAbi,
	EURE_ADDRESS,
	NOT_CARD_ADDRESSES,
	safeOwnersAbi,
	TopUpStatus,
} from "./config";

type Call = { to: Address; data: Hex };

export type CardCheck =
	| { kind: "empty" }
	| { kind: "invalid" }
	| { kind: "self" }
	| { kind: "notCard" }
	| { kind: "notSmartAccount" }
	| { kind: "gnosisPay"; balance: bigint }
	| { kind: "ownedSafe"; balance: bigint }
	| { kind: "otherSafe"; balance: bigint }
	| { kind: "notSafe" };

export type CardTopUpState = {
	configured: boolean;
	card?: Address;
	threshold: bigint;
	target: bigint;
	lastTopUp: number;
	minInterval: number;
	status?: TopUpStatus;
	breadIn: bigint;
	minEureOut: bigint;
	eurePerBread: bigint;
	allowance: bigint;
	cardBalance?: bigint;
};

const breadAddress = BREAD_ADDRESS as Address;
const BIG_ALLOWANCE = maxUint256 / BigInt(2);
const POLL_MS = 4_000;

/**
 * Reads the connected user's card auto top-up rule and sends the transactions
 * to turn it on, change it or turn it off.
 *
 * Embedded (Privy) wallets send gas-sponsored transactions, so the user needs no
 * xDAI. Other wallets go through wagmi. A Safe answers with a Safe transaction
 * id rather than a transaction hash, and multi-signer Safes only execute once
 * the other owners sign, so instead of waiting on receipts this waits until the
 * change is visible onchain.
 */
export function useCardTopUp(user?: Address) {
	const { isSafe } = useConnectedUser();
	const { wallets } = useWallets();
	const { sendSponsoredTransaction } = useSponsoredTx();
	const { sendTransactionAsync } = useSendTransaction();
	const publicClient = usePublicClient({
		config: publicConfig,
		chainId: CARD_TOP_UP_CHAIN_ID,
	});
	const [pending, setPending] = useState<string | null>(null);

	const embedded = wallets.find((w) => w.walletClientType === "privy");
	const isEmbedded = Boolean(
		user && embedded?.address?.toLowerCase() === user.toLowerCase()
	);

	const base = {
		address: CARD_TOP_UP_ADDRESS,
		abi: cardTopUpAbi,
		chainId: CARD_TOP_UP_CHAIN_ID,
	} as const;

	const reads = useReadContracts({
		config: publicConfig,
		contracts: user
			? [
					{ ...base, functionName: "configs", args: [user] },
					{ ...base, functionName: "preview", args: [user] },
					{ ...base, functionName: "oracleEurePerXdai" },
					{
						address: breadAddress,
						abi: ERC20_ABI,
						functionName: "allowance",
						args: [user, CARD_TOP_UP_ADDRESS],
						chainId: CARD_TOP_UP_CHAIN_ID,
					},
				]
			: [],
		query: { enabled: Boolean(user), refetchInterval: 15_000 },
	});

	const [cfgRes, previewRes, rateRes, allowanceRes] = reads.data ?? [];
	const cfg = cfgRes?.result as
		| readonly [Address, bigint, bigint, bigint, number, number, number]
		| undefined;
	const card =
		cfg && cfg[0] !== "0x0000000000000000000000000000000000000000"
			? cfg[0]
			: undefined;

	const cardBalanceRead = useReadContracts({
		config: publicConfig,
		contracts: card
			? [
					{
						address: EURE_ADDRESS,
						abi: ERC20_ABI,
						functionName: "balanceOf",
						args: [card],
						chainId: CARD_TOP_UP_CHAIN_ID,
					},
				]
			: [],
		query: { enabled: Boolean(card), refetchInterval: 15_000 },
	});

	const preview = previewRes?.result as
		| readonly [number, bigint, bigint]
		| undefined;

	const cardBalance = cardBalanceRead.data?.[0]?.result as bigint | undefined;
	const state = useMemo<CardTopUpState | undefined>(() => reads.data
		? {
				configured: Boolean(card),
				card,
				threshold: cfg?.[1] ?? BigInt(0),
				target: cfg?.[2] ?? BigInt(0),
				minInterval: cfg?.[4] ?? 0,
				lastTopUp: cfg?.[6] ?? 0,
				status: preview?.[0] as TopUpStatus | undefined,
				breadIn: preview?.[1] ?? BigInt(0),
				minEureOut: preview?.[2] ?? BigInt(0),
				eurePerBread: (rateRes?.result as bigint | undefined) ?? BigInt(0),
				allowance: (allowanceRes?.result as bigint | undefined) ?? BigInt(0),
				cardBalance,
			}
		: undefined,
	// eslint-disable-next-line react-hooks/exhaustive-deps
	[reads.data, cardBalance]);

	const refetch = useCallback(async () => {
		await Promise.all([reads.refetch(), cardBalanceRead.refetch()]);
	}, [reads, cardBalanceRead]);

	/** Validates a card address: shape, not a token/pool, a Safe, Gnosis Pay. */
	const checkCard = useCallback(
		async (value: string): Promise<CardCheck> => {
			const v = value.trim();
			if (!v) return { kind: "empty" };
			if (!isAddress(v)) return { kind: "invalid" };
			const addr = getAddress(v);
			if (user && addr.toLowerCase() === user.toLowerCase())
				return { kind: "self" };
			if (NOT_CARD_ADDRESSES.includes(addr.toLowerCase()))
				return { kind: "notCard" };
			if (!publicClient) return { kind: "notSafe" };

			const [code, balance, owners] = await Promise.all([
				publicClient.getCode({ address: addr }),
				publicClient.readContract({
					address: EURE_ADDRESS,
					abi: ERC20_ABI,
					functionName: "balanceOf",
					args: [addr],
				}),
				publicClient
					.readContract({
						address: addr,
						abi: safeOwnersAbi,
						functionName: "getOwners",
					})
					.catch(() => null),
			]);
			if (!code || code === "0x") return { kind: "notSmartAccount" };
			if (!owners) return { kind: "notSafe" };
			// Gnosis Pay accounts (Rebind included) have one placeholder owner,
			// 0x…02, and are controlled through a Delay module.
			if (owners.length === 1 && BigInt(owners[0]) === BigInt(2))
				return { kind: "gnosisPay", balance };
			if (user && owners.some((o) => o.toLowerCase() === user.toLowerCase()))
				return { kind: "ownedSafe", balance };
			return { kind: "otherSafe", balance };
		},
		[publicClient, user]
	);

	const send = useCallback(
		async (call: Call) => {
			if (isEmbedded) {
				await sendSponsoredTransaction(call, {
					uiOptions: { showWalletUIs: false },
				});
			} else {
				await sendTransactionAsync({
					...call,
					chainId: CARD_TOP_UP_CHAIN_ID,
				});
			}
		},
		[isEmbedded, sendSponsoredTransaction, sendTransactionAsync]
	);

	/** Polls fresh chain state until `done` returns true. */
	const waitFor = useCallback(
		async (done: (s: { card: Address; threshold: bigint; allowance: bigint }) => boolean) => {
			if (!publicClient || !user) return;
			const deadline = Date.now() + (isSafe ? 30 : 5) * 60_000;
			while (Date.now() < deadline) {
				const [c, allowance] = await Promise.all([
					publicClient.readContract({ ...base, functionName: "configs", args: [user] }),
					publicClient.readContract({
						address: breadAddress,
						abi: ERC20_ABI,
						functionName: "allowance",
						args: [user, CARD_TOP_UP_ADDRESS],
					}),
				]);
				if (done({ card: c[0], threshold: c[1], allowance })) return;
				await new Promise((r) => setTimeout(r, POLL_MS));
			}
			throw new Error(
				isSafe
					? "Still waiting for your Safe to execute the transaction. Check back once its signers have approved it."
					: "The transaction hasn't shown up onchain yet."
			);
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[publicClient, user, isSafe]
	);

	const run = useCallback(
		async (label: string, calls: Call[], done: Parameters<typeof waitFor>[0]) => {
			setPending(label);
			try {
				for (const call of calls) await send(call);
				setPending(isSafe ? "Waiting for your Safe's signers…" : "Confirming onchain…");
				await waitFor(done);
				await refetch();
			} finally {
				setPending(null);
			}
		},
		[send, waitFor, refetch, isSafe]
	);

	/** Turn on, or change, "keep my card at `amount` EURe". */
	const saveRule = useCallback(
		async (cardAddress: Address, amount: bigint) => {
			if (!state) throw new Error("Still loading");
			const rule = buildKeepRule(cardAddress, amount, state.eurePerBread);
			const calls: Call[] = [];
			if (state.allowance < BIG_ALLOWANCE) {
				calls.push({
					to: breadAddress,
					data: encodeFunctionData({
						abi: ERC20_ABI,
						functionName: "approve",
						args: [CARD_TOP_UP_ADDRESS, maxUint256],
					}),
				});
			}
			calls.push({
				to: CARD_TOP_UP_ADDRESS,
				data: encodeFunctionData({ abi: cardTopUpAbi, functionName: "setConfig", args: rule }),
			});
			await run(state.configured ? "Saving changes…" : "Turning on auto top-up…", calls, (s) =>
				s.card.toLowerCase() === cardAddress.toLowerCase() &&
				s.threshold === amount &&
				s.allowance >= BIG_ALLOWANCE
			);
		},
		[state, run]
	);

	/** Turn off: remove the rule and the BREAD approval. */
	const turnOff = useCallback(async () => {
		const calls: Call[] = [];
		if (state?.configured) {
			calls.push({
				to: CARD_TOP_UP_ADDRESS,
				data: encodeFunctionData({ abi: cardTopUpAbi, functionName: "clearConfig" }),
			});
		}
		if (state && state.allowance > BigInt(0)) {
			calls.push({
				to: breadAddress,
				data: encodeFunctionData({
					abi: ERC20_ABI,
					functionName: "approve",
					args: [CARD_TOP_UP_ADDRESS, BigInt(0)],
				}),
			});
		}
		if (!calls.length) return;
		await run("Turning off auto top-up…", calls, (s) =>
			s.card === "0x0000000000000000000000000000000000000000" && s.allowance === BigInt(0)
		);
	}, [state, run]);

	return {
		state,
		isLoading: reads.isLoading,
		needsApproval: !state || state.allowance < BIG_ALLOWANCE,
		isEmbedded,
		isSafe,
		pending,
		checkCard,
		saveRule,
		turnOff,
	};
}
