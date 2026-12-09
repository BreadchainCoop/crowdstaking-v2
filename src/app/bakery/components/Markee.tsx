import { Body, Caption } from "@breadcoop/ui";
// dist/ssr: context-free icons usable in server components
import { MegaphoneSimpleIcon } from "@phosphor-icons/react/dist/ssr";
import { MarkeeChangeMessage } from "./MarkeeChangeMessage";
import { CACHED_MARKEE, MARKEE_ADDRESS, fetchMarkee } from "./markeeCache";

export { MARKEE_ADDRESS };
const FALLBACK_MESSAGE = "Be the first to set a message on the Solidarity Fund.";

export const Markee = async ({
	variant = "card",
}: {
	// "banner": a slim bar, used as the sticky top-of-screen overlay.
	variant?: "card" | "banner";
}) => {
	const data = await fetchMarkee(CACHED_MARKEE);
	const message = data?.message || FALLBACK_MESSAGE;

	if (variant === "banner") {
		return (
			<div className="flex min-h-12 items-center gap-3 border-b-2 border-primary-orange bg-orange-0 px-4 py-2 shadow-[0px_4px_8px_0px_#1B201A1F]">
				<MegaphoneSimpleIcon
					size={20}
					weight="fill"
					className="shrink-0 text-primary-orange"
				/>
				<Body bold className="min-w-0 grow text-surface-ink">
					{message}
				</Body>
				<MarkeeChangeMessage address={MARKEE_ADDRESS} />
			</div>
		);
	}

	return (
		<div className="flex items-center gap-4 border-l-4 border-primary-orange bg-orange-0 px-5 py-4 shadow-[0px_4px_8px_0px_#1B201A0F]">
			<span className="flex h-10 w-10 shrink-0 items-center justify-center bg-white text-primary-orange">
				<MegaphoneSimpleIcon size={24} weight="fill" />
			</span>
			<span className="flex min-w-0 grow flex-col gap-0.5">
				<Caption className="font-bold uppercase tracking-wider text-primary-orange">
					Message from the community
				</Caption>
				<Body bold className="text-surface-ink">
					{message}
				</Body>
				{data?.name && (
					<Caption className="text-surface-grey-2">
						by {data.name}
					</Caption>
				)}
			</span>
			<MarkeeChangeMessage address={MARKEE_ADDRESS} />
		</div>
	);
};
