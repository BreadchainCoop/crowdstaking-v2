import { useEffect, useState } from "react";
import { TConnectedUserState } from "../core/hooks/useConnectedUser";
import { ParsedVote, useCurrentVotes } from "./useCurrentVotes";
import { Hex } from "viem";
import { useTransactions } from "../core/context/TransactionsContext/TransactionsContext";

export type CastVoteData = { [key: Hex]: number };
export type CastVoteStatusLoading = { status: "LOADING" };
export type CastVoteStatusSuccess = {
  status: "SUCCESS";
  data: CastVoteData | null;
};
export type CastVoteStatusError = { status: "ERROR" };

export type CastVoteState =
  | CastVoteStatusLoading
  | CastVoteStatusSuccess
  | CastVoteStatusError;

export function useCastVote(
  user: TConnectedUserState,
  lastClaimedBlockNumber: bigint | null
) {
  const [castVote, setCastVote] = useState<CastVoteState>({
    status: "LOADING",
  });

  const userAddress = (user.status === "CONNECTED" || user.status === "UNSUPPORTED_CHAIN") ? user.address : "";
  const { transactionsState } = useTransactions();

  const { data: votesData, refetch: refetchVotes } = useCurrentVotes(
    lastClaimedBlockNumber,
    userAddress as Hex | ""
  );

  const hasPendingVoteTransaction = transactionsState.submitted.some(
    (tx) => tx.data.type === "VOTE" && 
    (tx.status === "SUBMITTED" || tx.status === "SAFE_SUBMITTED")
  );

  // Polling is slow (5s), so refetch as soon as a vote transaction confirms.
  const confirmedVoteCount = transactionsState.submitted.filter(
    (tx) => tx.data.type === "VOTE" && tx.status === "CONFIRMED"
  ).length;

  useEffect(() => {
    if (confirmedVoteCount > 0) refetchVotes();
  }, [confirmedVoteCount, refetchVotes]);

  useEffect(() => {
    if (votesData) {
      const mostRecentVote = votesData.reduce<null | ParsedVote>(
        (acc, vote) => {
          if (vote.account !== userAddress) return acc;
          if (!acc) return vote;
          // Logs arrive in block order, so on a tie the later one is newer.
          return vote.blockTimestamp >= acc.blockTimestamp ? vote : acc;
        },
        null
      );
      setCastVote({
        status: "SUCCESS",
        data: mostRecentVote
          ? mostRecentVote.points.reduce<CastVoteData>((acc, curr, i) => {
              acc[mostRecentVote.projects[i]] = curr;
              return acc;
            }, {})
          : null,
      });
    }
  }, [votesData, userAddress]);

  return { castVote, hasPendingVoteTransaction };
}
