import { useEffect } from "react";
import { explorer, useNow } from "./shared";
import {
  currentTx,
  elapsedOf,
  formatElapsed,
  messageOf,
  milestonesOf,
  publishTx,
  type TxProgress,
  useTxProgress,
} from "./txProgress";

/** How long the tracker of a finished transaction stays on screen. */
const DONE_MS = 12_000;

/**
 * Tracker draws the transaction `progress`: its four milestones, what it is
 * waiting for, the time since it was sent, and its hash, which links to the
 * explorer once a block includes it. It removes a finished transaction after a
 * moment.
 */
const Tracker = ({ progress }: { progress: TxProgress }) => {
  const now = useNow();
  const { stage, txHash } = progress;
  const elapsed = elapsedOf(progress, now);
  const onChain = stage === "wallet" || stage === "done";

  useEffect(() => {
    if (stage !== "done") return;
    const timer = setTimeout(() => {
      if (currentTx() === progress) publishTx(null);
    }, DONE_MS);
    return () => clearTimeout(timer);
  }, [progress, stage]);

  return (
    <aside className="tx-tracker" aria-label="Transaction in progress">
      <ol className="tx-steps">
        {milestonesOf(progress).map(({ label, state }) => (
          <li key={label} className={`tx-step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            {label}
          </li>
        ))}
      </ol>
      <p className="tx-message" role="status">
        {messageOf(progress)}
      </p>
      <p className="tx-meta">
        {elapsed !== null && (
          <span className="tx-clock" title="Time since the transaction was sent">
            {formatElapsed(elapsed)}
          </span>
        )}
        {txHash !== null &&
          (onChain ? (
            <a href={`${explorer}/transaction/${txHash}`} target="_blank" rel="noreferrer">
              See the transaction
            </a>
          ) : (
            <code title={txHash}>{txHash.slice(0, 12)}…</code>
          ))}
        <button className="link" onClick={() => publishTx(null)}>
          Hide
        </button>
      </p>
    </aside>
  );
};

/**
 * TxTracker shows the transaction that the app is sending, at the bottom of
 * the window and over every view. It renders nothing when no transaction is in
 * progress.
 */
export const TxTracker = () => {
  const progress = useTxProgress();
  return progress === null ? null : <Tracker progress={progress} />;
};
