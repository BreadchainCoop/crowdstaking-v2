"use client";
import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Hex } from "viem";
import { ProjectRow, VoteForm } from "./components/ProjectRow";
import { ValueTestHelper } from "./components/ValueTestHelper";
import { CastVotePanel } from "./components/CastVote";
import { useConnectedUser } from "@/app/core/hooks/useConnectedUser";
import { ResultsPanel } from "./components/ResultsPanel";
import { useCurrentVotingDistribution } from "./useCurrentVotingDistribution";
import { useCastVote } from "./useCastVote";
import { DistributionOverview } from "./components/DistributionOverview";
import { VotingPower } from "./components/VotingPower";
import { useLastClaimedBlockNumber } from "./useLastClaimedBlockNumber";
import { useCycleLength } from "./useCycleLength";
import { Spinner } from "../core/components/Icons/Spinner";
import { useCycleDates } from "./useCycleDates";
import { useMinRequiredVotingPower } from "./useMinRequiredVotingPower";
// import { InfoCallout } from "./components/InfoCallout";
import { getProjectMeta, projectsMeta } from "../projectsMeta";
import { PageGrid } from "./components/PageGrid";
import { ProjectsProvider } from "@/app/core/context/ProjectContext/ProjectContext";
import { useVotingPower } from "./context/VotingPowerContext";
import { VotingHistory } from "./components/VotingHistory";
import {
	GovernanceHeader,
	GovernanceLoading,
} from "./components/GovernanceLoading";
import { useTransactions } from "../core/context/TransactionsContext/TransactionsContext";
import { useModal } from "../core/context/ModalContext";
import { sleep } from "@/utils/sleep";
import SafeAppsSDK from "@safe-global/safe-apps-sdk/dist/src/sdk";
import { TransactionStatus } from "@safe-global/safe-apps-sdk";

type VoteFormProjects = { [key: Hex]: number };

/** Identifies an on-chain project list, so the form can tell when it changed. */
function projectsKey(onChain: readonly Hex[]): string {
	return onChain.join(",");
}

/** Identifies the user's cast vote, so the form can tell when it changed. */
function castVoteKey(castVoteData: VoteFormProjects | null): string {
	return castVoteData ? JSON.stringify(castVoteData) : "";
}

function sumPoints(projects: VoteFormProjects): number {
	return Object.values(projects).reduce((acc, points) => acc + points, 0);
}

/** A fresh vote form for the on-chain list, seeded from the user's cast vote. */
function buildFormState(
	onChain: readonly Hex[],
	castVoteData: VoteFormProjects | null
) {
	const projects = buildFormProjects(onChain, castVoteData);
	return {
		projects,
		totalPoints: sumPoints(projects),
		projectsKey: projectsKey(onChain),
		castVoteKey: castVoteKey(castVoteData),
	};
}

/**
 * Vote form entries for the active projects the contract lists, keyed by their
 * current addresses. Points come from `source` by address, or else from a
 * `source` address with the same project name, so points recorded against a
 * project's old address (e.g. by a value test started before the swap) still
 * land on it.
 */
function buildFormProjects(
	onChain: readonly Hex[],
	source: VoteFormProjects | null
): VoteFormProjects {
	const pointsByName: { [name: string]: number } = {};
	if (source) {
		for (const address of Object.keys(source) as Hex[]) {
			const meta = projectsMeta[address];
			if (meta && pointsByName[meta.name] === undefined) {
				pointsByName[meta.name] = source[address];
			}
		}
	}

	return onChain.reduce<VoteFormProjects>((acc, address) => {
		const meta = projectsMeta[address];
		// Only include active projects in the vote form
		if (!meta?.active) return acc;
		acc[address] = source?.[address] ?? pointsByName[meta.name] ?? 0;
		return acc;
	}, {});
}

export function GovernancePage({ markee }: { markee?: ReactNode }) {
	const { transactionsState, transactionsDispatch } = useTransactions();
	const { user, isSafe } = useConnectedUser();
	const { currentVotingDistribution } = useCurrentVotingDistribution();
	const { lastClaimedBlocknumber } = useLastClaimedBlockNumber();
	const { cycleLength } = useCycleLength();
	const { castVote, hasPendingVoteTransaction } = useCastVote(
		user,
		lastClaimedBlocknumber
	);
	const { minRequiredVotingPower } = useMinRequiredVotingPower();

	const userVotingPower = useVotingPower();

	const { cycleDates } = useCycleDates(cycleLength);

	const [voteFormState, setVoteFormState] = useState<null | {
		projects: VoteFormProjects;
		totalPoints: number;
		// The on-chain project list and cast vote the form was built from.
		projectsKey: string;
		castVoteKey: string;
	}>(null);
	const [isRecasting, setIsRecasting] = useState<boolean>(false);
	const [showValueTest, setShowValueTest] = useState<boolean>(false);

	const { modalState, setModal } = useModal();

	useEffect(() => {
		if (modalState?.type === "CONFIRM_RECAST" && modalState.isConfirmed) {
			setModal(null);
			setIsRecasting(true);
		}
	}, [modalState, setModal]);

	useEffect(() => {
		if (
			castVote.status === "ERROR" ||
			currentVotingDistribution.status === "ERROR" ||
			cycleDates.status === "ERROR" ||
			cycleLength.status === "ERROR"
		) {
			const errorVars = [];

			if (castVote.status === "ERROR") errorVars.push("castVote");
			if (currentVotingDistribution.status === "ERROR")
				errorVars.push("currentVotingDistribution");
			if (cycleDates.status === "ERROR") errorVars.push("cycleDates");
			if (cycleLength.status === "ERROR") errorVars.push("cycleLength");

			if (errorVars.length > 0) {
				console.log("Error status in: ", errorVars.join(", "));
			}
		}
	}, [castVote, currentVotingDistribution, cycleDates, cycleLength]);

	// Build the form from the user's cast vote for this cycle, and rebuild it
	// when the contract's project list or that vote changes. Both refetch while
	// the page is open. The project list only changes in distributeYield(),
	// which also starts a new cycle, so the form must start over from the new
	// cycle's vote (usually none), not keep last cycle's points. Edits in
	// progress are kept while neither changes.
	useEffect(() => {
		if (
			currentVotingDistribution.status !== "SUCCESS" ||
			castVote.status !== "SUCCESS"
		)
			return;

		const onChain = currentVotingDistribution.data[0];
		const listKey = projectsKey(onChain);
		const voteKey = castVoteKey(castVote.data);
		const castVoteData = castVote.data;

		// Functional update, so the effect doesn't depend on voteFormState.
		// Returning the same state when nothing changed skips the re-render.
		setVoteFormState((state) => {
			if (state?.projectsKey === listKey && state.castVoteKey === voteKey)
				return state;
			return buildFormState(onChain, castVoteData);
		});
	}, [currentVotingDistribution, castVote]);

	const resetFormState = useCallback(() => {
		if (
			castVote.status !== "SUCCESS" ||
			currentVotingDistribution.status !== "SUCCESS"
		)
			return;

		setVoteFormState(
			buildFormState(currentVotingDistribution.data[0], castVote.data)
		);
	}, [castVote, currentVotingDistribution]);

	useEffect(() => {
		if (isRecasting) {
			resetFormState();
		}
	}, [isRecasting, resetFormState]);

	function updateValue(value: number, account: Hex) {
		setVoteFormState((state) => {
			if (!state) return state;
			// Copy `projects` too: mutating it in place would change the previous state.
			const projects: { [key: Hex]: number } = { ...state.projects, [account]: value };
			const totalPoints = Object.keys(projects).reduce(
				(acc, cur) => acc + projects[cur as Hex],
				0
			);
			return { ...state, projects, totalPoints };
		});
	}

	function distributeEqually() {
		setVoteFormState((state) => {
			if (!state) return state;
			const newState = { ...state };
			newState.projects = Object.keys(newState.projects).reduce<{
				[key: Hex]: number;
			}>((acc, cur) => {
				acc[cur as Hex] = 1;
				return acc;
			}, {});
			newState.totalPoints = Object.keys(newState.projects).length;
			return newState;
		});
	}

	// Seed the vote form from the value test's suggested point distribution.
	function applyValuePoints(points: { [key: Hex]: number }) {
		setVoteFormState((state) => {
			if (!state) return state;
			// The test resolves its cards once, on open. If the project list
			// changed since, its points are keyed by an old address, so match
			// them to the form by project name as well.
			const projects = buildFormProjects(
				Object.keys(state.projects) as Hex[],
				points
			);
			return { ...state, projects, totalPoints: sumPoints(projects) };
		});
		setShowValueTest(false);
	}

	const castTotalPoints =
		castVote.status === "SUCCESS" && castVote.data
			? Object.keys(castVote.data).reduce(
					(acc, cur) => acc + castVote.data![cur as Hex],
					0
			  )
			: 0;

	const userHasVoted = useMemo(() => {
		return castVote.status === "SUCCESS" &&
			castVote.data &&
			!hasPendingVoteTransaction
			? true
			: false;
	}, [castVote, hasPendingVoteTransaction]);

	const { userCanVote, totalUserVotingPower } = useMemo(() => {
		const totalUserVotingPower =
			userVotingPower &&
			userVotingPower.bread.status === "success" &&
			userVotingPower.butteredBread.status === "success"
				? userVotingPower.bread.value +
				  userVotingPower.butteredBread.value
				: null;

		const userCanVote =
			totalUserVotingPower &&
			totalUserVotingPower > Number(minRequiredVotingPower || 0)
				? true
				: false;

		return { userCanVote, totalUserVotingPower };
	}, [minRequiredVotingPower, userVotingPower]);

	const hasError =
		castVote.status === "ERROR" ||
		currentVotingDistribution.status === "ERROR" ||
		cycleDates.status === "ERROR" ||
		cycleLength.status === "ERROR";

	if (hasError) {
		return (
			<>
				<div className="w-full flex flex-col items-center pt-32">
					<h1>Please wait...</h1>
					<div className="mt-6 size-10 text-breadgray-grey">
						<Spinner />
					</div>
				</div>
				{user.features.votingHistory && (
					<section className="grow w-full max-w-[44rem] lg:max-w-[67rem] m-auto pb-16 px-4 lg:px-8">
						<PageGrid>
							<div className="col-span-12 row-start-1 row-span-1">
								<VotingHistory />
							</div>
						</PageGrid>
					</section>
				)}
			</>
		);
	}

	if (
		!voteFormState ||
		castVote.status === "LOADING" ||
		currentVotingDistribution.status === "LOADING" ||
		cycleDates.status === "LOADING" ||
		cycleLength.status === "LOADING" ||
		// The project list just changed and the form hasn't been rebuilt yet
		// (that happens in an effect). Rendering now would build the vote from
		// a form keyed by the old addresses.
		(currentVotingDistribution.status === "SUCCESS" &&
			voteFormState.projectsKey !==
				projectsKey(currentVotingDistribution.data[0]))
	)
		return (
			<GovernanceLoading
				user={user}
				cycleDates={cycleDates}
				distribution={currentVotingDistribution}
				minRequiredVotingPower={minRequiredVotingPower}
				userVotingPower={totalUserVotingPower}
			/>
		);

	// Active project addresses currently in the vote form.
	const activeAddresses = Object.keys(voteFormState.projects) as Hex[];

	// Not gated on `userCanVote` (that resolves async and would make the button
	// pop in). Renders inside VotingPower's connected branch, which already
	// swaps to "not enough power" when the user can't vote.
	const canUseValueTest =
		(!castVote.data || isRecasting) && activeAddresses.length >= 2;

	return (
		<section className="grow w-full max-w-[44rem] lg:max-w-[67rem] m-auto pb-16 px-4 lg:px-8">
			<div className="lg:grid lg:grid-cols-[2fr_1fr] lg:min-h-0 lg:gap-x-[1.0625rem] lg:gap-y-4 lg:content-between lg:mb-[1.625rem]">
				<GovernanceHeader />

				<div className="flex flex-col gap-6 mb-8 lg:mb-0 lg:max-w-[22.0625rem] lg:col-start-2 lg:row-start-1 lg:row-end-3 lg:ml-auto">
					<DistributionOverview cycleDates={cycleDates} />
					<ResultsPanel distribution={currentVotingDistribution} />
				</div>

				<div className="lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:h-full lg:gap-y-6">
					<VotingPower
						minRequiredVotingPower={minRequiredVotingPower}
						userVotingPower={totalUserVotingPower}
						userHasVoted={userHasVoted}
						cycleDates={cycleDates}
						userCanVote={userCanVote}
						user={user}
						distributeEqually={distributeEqually}
						isRecasting={isRecasting}
						onStartTest={() => setShowValueTest(true)}
						canStartTest={canUseValueTest}
					/>
					<div className="col-span-12 row-start-5 lg:col-start-1 lg:col-span-8 lg:row-start-3 grid grid-cols-1 gap-3">
						{markee}
						{currentVotingDistribution.data[0]
							.map((account, i) => ({
								account,
								castPoints:
									currentVotingDistribution.data[1][i],
							}))
							.toSorted((a, b) => {
								return (
									getProjectMeta(a.account).order -
									getProjectMeta(b.account).order
								);
							})
							.map((project, i) => {
								return (
									<div key={`project_row_${project.account}`}>
										<ProjectsProvider
											cycleLength={cycleLength.data}
											address={project.account}
										>
											<ProjectRow
												address={project.account}
											>
												<VoteForm
													value={
														voteFormState.projects[
															project.account
														]
													}
													updateValue={updateValue}
													address={project.account}
													totalPoints={
														voteFormState.totalPoints
													}
													user={user}
													userCanVote={userCanVote}
													disabled={
														!isRecasting &&
														!!castVote.data
													}
												/>
											</ProjectRow>
										</ProjectsProvider>
									</div>
								);
							})}
						<CastVotePanel
							user={user}
							userVote={/* One entry per on-chain project, in contract
							order. The form only holds active projects, so any other
							on-chain project gets 0 instead of shifting the array. */
							currentVotingDistribution.data[0].map(
								(account) =>
									voteFormState.projects[account] ?? 0
							)}
							userHasVoted={userHasVoted}
							userCanVote={userCanVote}
							isSafe={isSafe}
							isRecasting={isRecasting}
							setIsRecasting={setIsRecasting}
							resetFormState={resetFormState}
						/>
					</div>
				</div>
			</div>

			<VotingHistory />

			{showValueTest && (
				<ValueTestHelper
					activeAddresses={activeAddresses}
					onComplete={applyValuePoints}
					onClose={() => setShowValueTest(false)}
				/>
			)}
		</section>
	);
}
