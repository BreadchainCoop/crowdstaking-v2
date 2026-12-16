"use client";

import { useEffect, useRef, useState } from "react";
import { Address } from "viem";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Body, LiftedButton } from "@breadcoop/ui";
import { CopyIcon, CheckIcon } from "@phosphor-icons/react";

import { copyToClipboard } from "@/utils/copy-to-clipboard";

type Iban = { iban: string; bic?: string; name?: string; address?: string; chain?: string };
type Details = { connected: boolean; ibans?: Iban[] };

const QUERY_KEY = ["monerium-details"];

/** "EE12 3456 …" for reading; copy gives the plain IBAN. */
const groupIban = (iban: string) => iban.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();

async function fetchDetails(): Promise<Details> {
	const res = await fetch("/api/monerium/details", { cache: "no-store" });
	if (!res.ok) throw new Error("Could not reach Monerium");
	return res.json();
}

/**
 * The bank details (IBAN, BIC, account holder) of the user's card, read from
 * Monerium, which issues Gnosis Pay and Rebind IBANs. The user signs in on
 * Monerium's own page; we only ever hold a short-lived read token in an
 * httpOnly cookie and never store the details.
 */
export function CardBankDetails({ card }: { card?: Address }) {
	const queryClient = useQueryClient();
	const sectionRef = useRef<HTMLDivElement>(null);
	const [loginResult, setLoginResult] = useState<string | null>(null);
	const { data, isLoading, isError } = useQuery({
		queryKey: QUERY_KEY,
		queryFn: fetchDetails,
		staleTime: 60_000,
		retry: false,
	});

	// Coming back from Monerium: note the result, tidy the URL, bring this into view.
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const result = params.get("monerium");
		if (!result) return;
		setLoginResult(result);
		params.delete("monerium");
		const query = params.toString();
		window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : ""));
		sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
	}, []);

	const signOut = async () => {
		await fetch("/api/monerium/logout", { method: "POST" });
		setLoginResult(null);
		queryClient.setQueryData(QUERY_KEY, { connected: false });
	};

	const ibans = data?.ibans ?? [];
	const forCard = card
		? ibans.filter((i) => i.address?.toLowerCase() === card.toLowerCase())
		: [];
	const shown = forCard.length > 0 ? forCard : ibans;

	return (
		<div ref={sectionRef} className="flex flex-col gap-3 border-t border-paper-2 pt-6">
			<Body className="font-bold text-surface-ink">Bank details</Body>

			{isLoading ? (
				<Body className="text-surface-grey">Loading…</Body>
			) : isError ? (
				<Body className="text-system-red">Couldn&apos;t reach Monerium. Try again later.</Body>
			) : !data?.connected ? (
				<>
					<Body className="text-surface-grey">
						See your card&apos;s IBAN and BIC to receive bank transfers. You&apos;ll sign in
						with Monerium, who issue your card&apos;s IBAN, using the email you used for
						Rebind. Never set a Monerium password? Use &ldquo;Forgot password&rdquo; on
						their sign-in page.
					</Body>
					{loginResult === "error" && (
						<Body className="text-system-red text-sm">
							Signing in to Monerium didn&apos;t work. Please try again.
						</Body>
					)}
					<div className="max-w-xs">
						<LiftedButton
							preset="stroke"
							width="full"
							onClick={() => {
								window.location.href = "/api/monerium/login";
							}}
						>
							Show my bank details
						</LiftedButton>
					</div>
				</>
			) : ibans.length === 0 ? (
				<>
					<Body className="text-surface-grey">
						There&apos;s no IBAN on this Monerium account yet. You can set one up in the
						Rebind app.
					</Body>
					<SignOut onClick={signOut} />
				</>
			) : (
				<>
					{shown.map((i) => (
						<div key={i.iban} className="grid gap-3 bg-paper-1 p-5 sm:grid-cols-3">
							{i.name && <Detail label="Account holder" value={i.name} />}
							<Detail label="IBAN" value={groupIban(i.iban)} copy={i.iban.replace(/\s+/g, "")} />
							{i.bic && <Detail label="BIC" value={i.bic} copy={i.bic} />}
						</div>
					))}
					{card && forCard.length === 0 && (
						<Body className="text-surface-grey text-sm">
							This IBAN pays into a different account than the card set up above.
						</Body>
					)}
					<Body className="text-surface-grey text-sm">
						Euro transfers to this IBAN arrive on your card as EURe.
					</Body>
					<SignOut onClick={signOut} />
				</>
			)}
		</div>
	);
}

function Detail({ label, value, copy }: { label: string; value: string; copy?: string }) {
	const [copied, setCopied] = useState(false);
	return (
		<div className="flex flex-col gap-1 min-w-0">
			<Body className="text-surface-grey text-sm">{label}</Body>
			<div className="flex items-center gap-2">
				<Body className="font-bold text-surface-ink break-all">{value}</Body>
				{copy && (
					<button
						type="button"
						aria-label={`Copy ${label}`}
						className="shrink-0 text-surface-grey transition-colors hover:text-surface-ink"
						onClick={async () => {
							await copyToClipboard(copy);
							setCopied(true);
							setTimeout(() => setCopied(false), 1500);
						}}
					>
						{copied ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
					</button>
				)}
			</div>
		</div>
	);
}

function SignOut({ onClick }: { onClick: () => void }) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="self-start text-sm text-surface-grey underline hover:text-surface-ink"
		>
			Hide bank details and sign out of Monerium
		</button>
	);
}
