import {
  type ReactNode,
  createContext,
  useContext,
  useReducer,
  useMemo,
  useEffect,
  useRef,
} from "react";
import {
  TTransactionsDispatch,
  TTransactionsState,
  TransactionsReducer,
} from "./TransactionsReducer";
import { TransactionWatcher } from "./TransactionsWatcher";
import { SafeTransactionWatcher } from "./SafeTransactionWatcher";
import { useRefreshBackersAfterBake } from "../../hooks/useRefreshBackersAfterBake";

const TransactionsContext = createContext<
  | {
      transactionsState: TTransactionsState;
      transactionsDispatch: TTransactionsDispatch;
    }
  | undefined
>(undefined);

function TransactionsProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(TransactionsReducer, {
    new: null,
    submitted: [],
  });

  // Refresh the Supporters count after each confirmed bake (wallet or Safe).
  const refreshBackers = useRefreshBackersAfterBake();
  const handledBakes = useRef(new Set<string>());
  useEffect(() => {
    for (const tx of state.submitted) {
      if (tx.status !== "CONFIRMED" || tx.data.type !== "BAKE") continue;
      if (handledBakes.current.has(tx.hash)) continue;
      handledBakes.current.add(tx.hash);
      refreshBackers();
    }
  }, [state.submitted, refreshBackers]);

  const value = useMemo(
    () => ({ transactionsState: state, transactionsDispatch: dispatch }),
    [state, dispatch]
  );

  return (
    <TransactionsContext.Provider value={value}>
      {value.transactionsState.submitted.map((transaction) => {
        if (transaction.status === "SUBMITTED") {
          return (
            <TransactionWatcher
              key={`watching_transaction_${transaction.hash}`}
              transaction={transaction}
              transactionsDispatch={value.transactionsDispatch}
            />
          );
        }
        if (transaction.status === "SAFE_SUBMITTED") {
          return (
            <SafeTransactionWatcher
              key={`watching_safe_transaction_${transaction.hash}`}
              transaction={transaction}
              transactionsDispatch={value.transactionsDispatch}
            />
          );
        }
        return null;
      })}
      {children}
    </TransactionsContext.Provider>
  );
}

const useTransactions = () => {
  const context = useContext(TransactionsContext);
  if (context === undefined) {
    throw new Error(
      "useTransactions must be used within a TransactionsProvider"
    );
  }
  return context;
};

export { TransactionsProvider, useTransactions };
