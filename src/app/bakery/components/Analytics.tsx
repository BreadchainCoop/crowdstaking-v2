"use client";

import { LiftedButton } from "@breadcoop/ui";
import { ArrowUpRightIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";

export const ViewAnalytics = () => {
	const router = useRouter();

	return (
		<div className="lifted-button-container max-w-[10.6875rem]">
			<LiftedButton
				preset="stroke"
				className="border border-black !py-1 px-4 !h-8"
				onClick={() => {
					window.open(
						"https://gnosisscan.io/token/0xa555d5344f6FB6c65da19e403Cb4c1eC4a1a5Ee3",
						"_blank",
						"noopener,noreferrer"
					);
				}}
				rightIcon={
					<ArrowUpRightIcon color="var(--color-primary-orange)" />
				}
			>
				View analytics
			</LiftedButton>
		</div>
	);
};
