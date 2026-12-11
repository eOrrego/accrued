import { useSyncExternalStore } from "react";

/** The stages of a transaction, in the order it goes through them. */
export type TxStage = "sign" | "send" | "block" | "wallet" | "done";

/** The transaction that the app is sending. */
export type TxProgress = {
  stage: TxStage;
  /** Name of the wallet that signs the transaction. */
  walletName: string;
  /** Hash of the transaction, from the moment the provider accepts it. */
  txHash: string | null;
  /** Local clock time at which the provider accepted the transaction. */
  sentAt: number | null;
  /** Local clock time at which the transaction reached its last stage. */
  endedAt: number | null;
};

/** A point that a transaction reaches, and whether it has reached it. */
export type Milestone = { label: string; state: "done" | "current" | "pending" };

const ORDER: TxStage[] = ["sign", "send", "block", "wallet", "done"];

let current: TxProgress | null = null;
const listeners = new Set<() => void>();

/**
 * publishTx sets the transaction in progress and tells every subscriber. The
 * app sends one transaction at a time, so a single value describes it. null
 * means that no transaction is in progress.
 */
export const publishTx = (next: TxProgress | null) => {
  current = next;
  for (const listener of listeners) listener();
};

/** currentTx returns the transaction in progress, or null. */
export const currentTx = () => current;

/** subscribeTx calls `listener` on every change. It returns the function that stops the calls. */
export const subscribeTx = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** useTxProgress returns the transaction in progress and follows its changes. */
export const useTxProgress = () => useSyncExternalStore(subscribeTx, currentTx);

/**
 * milestonesOf lists the four milestones of a transaction, in order, with the
 * state of each one at the stage of `progress`. The stage in progress is the
 * current milestone, and a finished transaction has reached all four.
 */
export const milestonesOf = ({ stage, walletName }: TxProgress): Milestone[] => {
  const reached = ORDER.indexOf(stage);
  return ["Signed", "Sent", "In a block", `${walletName} up to date`].map((label, index) => ({
    label,
    state: index < reached ? "done" : index === reached ? "current" : "pending",
  }));
};

/** messageOf says in one sentence what the transaction is waiting for. */
export const messageOf = ({ stage, walletName }: TxProgress): string => {
  switch (stage) {
    case "sign":
      return `Confirm the transaction in ${walletName}.`;
    case "send":
      return "Sending it to the chain.";
    case "block":
      return "Waiting for a block to include it. This usually takes under a minute.";
    case "wallet":
      return `It is on chain. ${walletName} takes a minute or two to show it, and then the buttons come back.`;
    case "done":
      return "Done. The transaction is on chain.";
  }
};

/**
 * elapsedOf returns the milliseconds since the provider accepted the
 * transaction, up to `now` or up to the moment it finished. It returns null
 * for a transaction that has not been sent.
 */
export const elapsedOf = ({ sentAt, endedAt }: TxProgress, now: number): number | null =>
  sentAt === null ? null : Math.max(0, (endedAt ?? now) - sentAt);

/** formatElapsed writes a duration in milliseconds as minutes and seconds. */
export const formatElapsed = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
