"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Address, formatUnits, getAddress, parseUnits } from "viem";
import { Body, Heading2, LiftedButton } from "@breadcoop/ui";
import { CaretDownIcon, CreditCardIcon } from "@phosphor-icons/react";

import { useTokenBalances } from "@/app/core/context/TokenBalanceContext/TokenBalanceContext";
import { useToast } from "@/app/core/context/ToastContext/ToastContext";
import { formatBalance, truncateAddress } from "@/app/core/util/formatter";
import { sanitizeInputValue } from "@/app/core/util/sanitizeInput";
import {
	AMOUNT_PRESETS,
	breadForEure,
	isKeepMode,
	TopUpStatus,
	withCushion,
} from "./config";
import { CardCheck, CardTopUpState, useCardTopUp } from "./useCardTopUp";
import { CardBankDetails } from "./CardBankDetails";

const CARD_CLASSES = "bg-paper-0 border border-paper-2 p-5 md:p-8";
const FIELD_CLASSES =
	"flex flex-col gap-1 border border-paper-2 bg-paper-0 px-5 py-3";

const eurFormat = new Intl.NumberFormat("en-IE", {
	style: "currency",
	currency: "EUR",
});
const eur = (wei: bigint) => eurFormat.format(Number(formatUnits(wei, 18)));
const usd = (wei: bigint) => `$${formatBalance(Number(formatUnits(wei, 18)), 2)}`;

/**
 * "Card auto top-up" on the account page: keep a Rebind card funded from the
 * user's BREAD balance.
 */
export function CardTopUpCard({
	address,
	showBankDetails = false,
}: {
	address: Address;
	showBankDetails?: boolean;
}) {
	const topUp = useCardTopUp(address);
	const [editing, setEditing] = useState(false);
	const [open, setOpen] = useState(false);
	const { state, isLoading } = topUp;

	// Someone without a rule sees a single "spend your BREAD" button first;
	// it opens a short explainer and the form.
	if (!isLoading && state && !state.configured) {
		return (
			<div className={clsx(CARD_CLASSES, "flex flex-col gap-6")}>
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-expanded={open}
					aria-controls="card-top-up-setup"
					className="group flex w-full items-center gap-4 text-left"
				>
					<CardIcon className="hidden sm:flex" />
					<span className="flex flex-1 flex-col gap-1">
						<Heading2 className="font-breadDisplay font-black text-surface-ink text-2xl tracking-[-0.02em] group-hover:text-orange-2">
							Want to spend your BREAD on everyday purchases?
						</Heading2>
						<Body className="text-surface-grey">
							Link a Rebind card and we&apos;ll keep it topped up from your BREAD.
						</Body>
					</span>
					<CaretDownIcon
						size={24}
						className={clsx("shrink-0 text-orange-2 transition-transform", open && "rotate-180")}
					/>
				</button>

				{open && (
					<div id="card-top-up-setup" className="flex flex-col gap-6">
						<HowItWorks />
						<TopUpForm state={state} topUp={topUp} onDone={() => setOpen(false)} />
					</div>
				)}

				{showBankDetails && open && <CardBankDetails card={state.card} />}
			</div>
		);
	}

	return (
		<div className={clsx(CARD_CLASSES, "flex flex-col gap-6")}>
			<div className="flex items-center gap-4">
				<CardIcon />
				<Heading2 className="font-breadDisplay font-black text-surface-ink text-2xl tracking-[-0.02em]">
					Card auto top-up
				</Heading2>
			</div>

			{isLoading || !state ? (
				<Body className="text-surface-grey">Loading…</Body>
			) : !editing ? (
				<TopUpDashboard
					state={state}
					pending={topUp.pending}
					onEdit={() => setEditing(true)}
					onTurnOff={topUp.turnOff}
				/>
			) : (
				<TopUpForm
					state={state}
					topUp={topUp}
					onDone={() => setEditing(false)}
					onCancel={() => setEditing(false)}
				/>
			)}

			{showBankDetails && <CardBankDetails card={state?.card} />}
		</div>
	);
}

function CardIcon({ className = "flex" }: { className?: string }) {
	return (
		<span className={clsx(className, "size-12 shrink-0 items-center justify-center rounded-full bg-paper-1 text-orange-2")}>
			<CreditCardIcon size={24} />
		</span>
	);
}

const HOW_IT_WORKS = [
	["Your BREAD stays in your account", "It keeps supporting the Solidarity Fund until you spend it."],
	["You choose how much to keep on your card", "When your card drops below that amount, we swap just enough BREAD to euros and send it to your card."],
	["You stay in control", "Your BREAD can only go to your own card, at most once an hour. Turn it off any time."],
] as const;

function HowItWorks() {
	return (
		<ol className="grid grid-cols-1 gap-3 md:grid-cols-3">
			{HOW_IT_WORKS.map(([title, text], i) => (
				<li key={title} className="bg-paper-1 p-4 flex flex-col gap-1">
					<span className="font-breadDisplay font-black text-orange-2 text-xl">{i + 1}</span>
					<Body bold className="text-surface-ink">{title}</Body>
					<Body className="text-surface-grey text-sm">{text}</Body>
				</li>
			))}
		</ol>
	);
}

function TopUpDashboard({
	state,
	pending,
	onEdit,
	onTurnOff,
}: {
	state: CardTopUpState;
	pending: string | null;
	onEdit: () => void;
	onTurnOff: () => Promise<void>;
}) {
	const { toastDispatch } = useToast();
	const keep = isKeepMode(state.threshold, state.target);
	const nextAt = new Date((state.lastTopUp + state.minInterval) * 1000);

	let title = "Auto top-up is on";
	let detail = keep
		? `We'll keep your card at ${eur(state.threshold)}. Whenever it drops below, we top it back up.`
		: `When your card drops below ${eur(state.threshold)}, we refill it to ${eur(state.target)}.`;
	if (state.allowance === BigInt(0)) {
		title = "Auto top-up is paused";
		detail = "BREAD is no longer approved for refills. Save the rule again to resume.";
	} else if (state.status === TopUpStatus.Ready) {
		title = "Refill on its way";
		detail = `Your card is below ${eur(state.threshold)}. It will be refilled within a few minutes.`;
	} else if (state.status === TopUpStatus.CoolingDown) {
		title = "Refilled recently";
		detail = `Refills happen at most once an hour. The next one can happen after ${nextAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;
	} else if (state.status === TopUpStatus.NoBreadAvailable) {
		title = "Not enough BREAD";
		detail = "Your card is low but there isn't enough BREAD to refill it. Deposit more to keep refills going.";
	}

	const handleTurnOff = async () => {
		try {
			await onTurnOff();
			toastDispatch({
				type: "CUSTOM",
				payload: { variant: "success", message: "Card auto top-up turned off." },
			});
		} catch (error) {
			console.error("Card top-up turn off error__", error);
			toastDispatch({
				type: "CUSTOM",
				payload: { variant: "error", message: errorMessage(error) },
			});
		}
	};

	return (
		<div className="flex flex-col gap-5">
			<div className="flex flex-col items-center gap-1 text-center">
				<span className="font-breadDisplay font-black text-orange-2 text-[48px] leading-12 tracking-[-0.02em]">
					{state.cardBalance === undefined ? "—" : eur(state.cardBalance)}
				</span>
				<Body className="font-bold text-surface-grey">On your card</Body>
			</div>

			<div className="bg-paper-1 p-5 flex flex-col gap-1">
				<Body bold className="text-surface-ink">{title}</Body>
				<Body className="text-surface-grey">{detail}</Body>
			</div>

			<dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
				<Fact label="Card">{state.card ? truncateAddress(state.card) : "—"}</Fact>
				<Fact label={keep ? "Keep card at" : "Refill to"}>
					{eur(keep ? state.threshold : state.target)}
				</Fact>
				<Fact label="Last refill">
					{state.lastTopUp ? new Date(state.lastTopUp * 1000).toLocaleString() : "Not yet"}
				</Fact>
			</dl>

			{pending ? (
				<Body className="text-surface-grey text-center">{pending}</Body>
			) : (
				<div className="flex gap-3.75 flex-wrap sm:flex-nowrap">
					<div className="lifted-button-container flex-1">
						<LiftedButton preset="secondary" onClick={onEdit} width="full">
							Edit
						</LiftedButton>
					</div>
					<div className="lifted-button-container flex-1">
						<LiftedButton preset="stroke" onClick={handleTurnOff} width="full">
							Turn off
						</LiftedButton>
					</div>
				</div>
			)}
		</div>
	);
}

function TopUpForm({
	state,
	topUp,
	onDone,
	onCancel,
}: {
	state: CardTopUpState;
	topUp: ReturnType<typeof useCardTopUp>;
	onDone: () => void;
	onCancel?: () => void;
}) {
	const { BREAD } = useTokenBalances();
	const { toastDispatch } = useToast();
	const keep = state.configured ? isKeepMode(state.threshold, state.target) : true;

	const [card, setCard] = useState(state.card ?? "");
	const [amount, setAmount] = useState(
		state.configured
			? formatUnits(keep ? state.threshold : state.target, 18)
			: ""
	);
	const [check, setCheck] = useState<CardCheck>({ kind: "empty" });

	const { checkCard } = topUp;
	useEffect(() => {
		let cancelled = false;
		const t = setTimeout(() => {
			checkCard(card)
				.then((c) => !cancelled && setCheck(c))
				.catch(() => !cancelled && setCheck({ kind: "notSafe" }));
		}, 400);
		return () => {
			cancelled = true;
			clearTimeout(t);
		};
	}, [card, checkCard]);

	const amountWei = (() => {
		try {
			return parseUnits(amount || "0", 18);
		} catch {
			return BigInt(0);
		}
	})();
	const fullRefill = breadForEure(withCushion(amountWei), state.eurePerBread);
	const breadBalance = BREAD?.status === "SUCCESS" ? parseUnits(BREAD.value, 18) : BigInt(0);
	const eurePerBread = Number(formatUnits(state.eurePerBread, 18));

	const cardOk = ["gnosisPay", "ownedSafe", "otherSafe", "notSafe", "notSmartAccount"].includes(check.kind);
	const canSave = cardOk && amountWei >= parseUnits("1", 18) && !topUp.pending;

	const save = async () => {
		try {
			await topUp.saveRule(getAddress(card.trim()), amountWei);
			toastDispatch({
				type: "CUSTOM",
				payload: {
					variant: "success",
					message: state.configured ? "Card auto top-up updated." : "Card auto top-up is on.",
				},
			});
			onDone();
		} catch (error) {
			console.error("Card top-up save error__", error);
			toastDispatch({
				type: "CUSTOM",
				payload: { variant: "error", message: errorMessage(error) },
			});
		}
	};

	const steps = topUp.isEmbedded
		? "No gas needed: we cover the network fee."
		: !topUp.needsApproval
			? "One confirmation in your wallet."
			: "Two confirmations in your wallet: allow BREAD, then save.";

	return (
		<div className="flex flex-col gap-5">
			<div className={FIELD_CLASSES}>
				<Body className="text-surface-grey">Your Rebind card address</Body>
				<input
					aria-label="Rebind card address"
					value={card}
					onChange={(e) => setCard(e.target.value.trim())}
					placeholder="0x..."
					spellCheck={false}
					autoComplete="off"
					className="w-full bg-transparent font-mono text-base text-surface-ink outline-none placeholder:text-surface-grey"
				/>
				<Body className="text-surface-grey text-sm">
					The account your card spends from, shown in the Rebind app. Euro cards only.
				</Body>
			</div>
			<CardCheckNote check={check} />

			<div className={FIELD_CLASSES}>
				<label htmlFor="card-top-up-amount">
					<Body className="text-surface-grey">Keep my card at</Body>
				</label>
				<div className="flex items-center gap-2 border border-paper-2 bg-paper-1 px-3 py-2 focus-within:border-primary-orange">
					<span className="text-2xl font-bold text-surface-ink">€</span>
					<input
						id="card-top-up-amount"
						value={amount}
						onChange={(e) => setAmount(sanitizeInputValue(e.target.value))}
						inputMode="decimal"
						placeholder="Type any amount"
						className="w-full bg-transparent text-2xl font-bold text-surface-ink outline-none placeholder:text-surface-grey placeholder:font-normal"
					/>
				</div>
				<div className="flex flex-wrap items-center gap-2 pt-1">
					<Body className="text-surface-grey text-sm">Or pick one:</Body>
					{AMOUNT_PRESETS.map((p) => (
						<button
							key={p}
							type="button"
							onClick={() => setAmount(String(p))}
							aria-pressed={Number(amount) === p}
							className={clsx(
								"border px-3 py-1 text-sm font-bold transition-colors",
								Number(amount) === p
									? "border-primary-orange bg-primary-orange text-paper-0"
									: "border-paper-2 text-surface-ink hover:bg-paper-1"
							)}
						>
							€{p}
						</button>
					))}
				</div>
			</div>

			{amountWei > BigInt(0) && state.eurePerBread > BigInt(0) && (
				<div className="bg-paper-1 p-5 flex flex-col gap-1">
					<Body className="text-surface-ink">
						Whenever your card drops below {eur(amountWei)}, we top it back up.
						A refill from empty uses about {usd(fullRefill)} of your balance
						(1 BREAD ≈ €{eurePerBread.toFixed(2)}).
					</Body>
					{breadBalance < fullRefill && (
						<Body className="text-system-red text-sm">
							You have {usd(breadBalance)}, less than a full refill. Refills stop
							when your balance runs out.
						</Body>
					)}
					<Body className="text-surface-grey text-sm">
						Your BREAD can only ever be sent to this card, at most once an hour.
						You can turn this off at any time.
					</Body>
				</div>
			)}

			{topUp.pending ? (
				<Body className="text-surface-grey text-center">{topUp.pending}</Body>
			) : (
				<div className="flex flex-col gap-2">
					<div className="flex gap-3.75 flex-wrap sm:flex-nowrap">
						<div className="lifted-button-container flex-1">
							<LiftedButton onClick={save} disabled={!canSave} width="full">
								{state.configured ? "Save changes" : "Turn on auto top-up"}
							</LiftedButton>
						</div>
						{onCancel && (
							<div className="lifted-button-container flex-1">
								<LiftedButton preset="stroke" onClick={onCancel} width="full">
									Cancel
								</LiftedButton>
							</div>
						)}
					</div>
					<Body className="text-surface-grey text-sm text-center">
						{topUp.isSafe
							? "Your Safe's signers will need to approve this."
							: steps}
					</Body>
				</div>
			)}
		</div>
	);
}

function CardCheckNote({ check }: { check: CardCheck }) {
	const messages: Partial<Record<CardCheck["kind"], [string, "ok" | "warn" | "err"]>> = {
		invalid: ["That doesn't look like a valid address.", "err"],
		self: ["This is your account address, not a card. Paste your Rebind card's address.", "err"],
		notCard: ["That's a token or app contract, not a card. Paste your Rebind card's address.", "err"],
		notSmartAccount: ["This address isn't a smart account. Rebind card accounts are, so double-check you copied the right one.", "warn"],
		notSafe: ["This contract isn't a Safe account. Rebind card accounts are, so double-check you copied the right one.", "warn"],
	};
	let entry = messages[check.kind];
	if (check.kind === "gnosisPay")
		entry = [`Card account found · ${eur(check.balance)} on it now. Check it matches the address in your Rebind app.`, "ok"];
	if (check.kind === "ownedSafe")
		entry = [`Card account found · you're an owner · ${eur(check.balance)} on it now.`, "ok"];
	if (check.kind === "otherSafe")
		entry = [`Safe account found (${eur(check.balance)} on it), but you're not one of its owners. Make sure it's your card.`, "warn"];
	if (!entry) return null;
	const [text, tone] = entry;
	return (
		<Body
			className={clsx(
				"text-sm -mt-3",
				tone === "ok" && "text-system-green",
				tone === "warn" && "text-system-warning",
				tone === "err" && "text-system-red"
			)}
		>
			{text}
		</Body>
	);
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<div className="bg-paper-1 p-4 flex flex-col gap-1">
			<dt>
				<Body className="text-surface-grey text-sm">{label}</Body>
			</dt>
			<dd>
				<Body bold className="text-surface-ink">{children}</Body>
			</dd>
		</div>
	);
}

function errorMessage(error: unknown): string {
	const e = error as { shortMessage?: string; message?: string; code?: number };
	if (e?.code === 4001 || /reject|denied|cancel/i.test(e?.shortMessage ?? e?.message ?? ""))
		return "Transaction cancelled.";
	return e?.shortMessage ?? e?.message ?? "Something went wrong.";
}
