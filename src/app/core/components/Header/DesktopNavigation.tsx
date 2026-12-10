import { useConnectedUser } from "../../hooks/useConnectedUser";
import { LoginButton } from "@/app/components/login-button";
import NavAccountMenu from "@/app/components/nav/account-menu";
import PageMenuLink from "./page-menu-link";
import { SafeIndicatorBadge } from "./SafeIndicatorBadge";
import { useOpenFundWallet } from "@/app/components/fund-wallet/useOpenFundWallet";

function DesktopNavigation({ currentPath }: { currentPath: string }) {
	const { user, isSafe } = useConnectedUser();
	const openFundWallet = useOpenFundWallet();
	return (
		<div className="hidden md:flex md:flex-grow md:items-center md:gap-8 md:ml-auto md:max-w-max">
			<nav
				aria-label="site navigation"
				className="flex items-center justify-start gap-4"
			>
				<PageMenuLink isCurrentPage={currentPath === "/"} href="/">
					Home
				</PageMenuLink>
				{/* The homepage has no bake form, so "Bake" opens the deposit
				    flow directly instead of linking back to "/". */}
				<PageMenuLink onClick={openFundWallet}>Bake</PageMenuLink>
				{user.features.governancePage === true && (
					<PageMenuLink
						isCurrentPage={currentPath.includes("/governance")}
						href="/governance"
					>
						Governance
					</PageMenuLink>
				)}
				{(user.status === "CONNECTED" ||
					user.status === "UNSUPPORTED_CHAIN") && (
					<PageMenuLink
						isCurrentPage={currentPath.includes("/profile")}
						href="/profile"
					>
						My Account
					</PageMenuLink>
				)}
				{/* <LiftedButton className="h-14 mt-0.5" rightIcon={<SignIn />}>Sign in</LiftedButton> */}
				{/* <DesktopNavigationLink
        href="https://gnosisscan.io/token/0xa555d5344f6FB6c65da19e403Cb4c1eC4a1a5Ee3"
        isExternal
      >
        Analytics <span className="ml-2"></span>
        <LinkIcon />
      </DesktopNavigationLink>
      <DesktopNavigationLink href="https://docs.bread.coop" isExternal>
        Docs <span className="ml-2"></span><LinkIcon />
      </DesktopNavigationLink> */}
			</nav>
			{isSafe && user.status === "CONNECTED" && <SafeIndicatorBadge />}
			{user.status === "CONNECTED" ? (
				<NavAccountMenu />
			) : (
				<LoginButton user={user} />
			)}
		</div>
	);
}

export default DesktopNavigation;
