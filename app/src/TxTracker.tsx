import { useEffect, useState } from "react";
import { CopyButton, Transaction } from "./Feedback";
import { useNow } from "./shared";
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
  const [focused, setFocused] = useState(false);
  const { stage, txHash } = progress;
  const elapsed = elapsedOf(progress, now);
  const onChain = stage === "wallet" || stage === "done";
  // The final wallet check can time out even after the transaction confirms.
  const milestones = milestonesOf(progress);

  useEffect(() => {
    if (stage !== "done" || focused) return;
    const timer = setTimeout(() => {
      if (currentTx() === progress) publishTx(null);
    }, DONE_MS);
    return () => clearTimeout(timer);
  }, [progress, stage, focused]);

  return (
    <aside
      className="tx-tracker"
      aria-label="Transaction status"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <ol className="tx-steps">
        {milestones.map(({ label, state }, index) => (
          <li key={label} className={`tx-step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            {index === milestones.length - 1 ? `${progress.walletName} sync check` : label}
          </li>
        ))}
      </ol>
      <p className="tx-message">
        {stage === "done" ? <strong>Transaction confirmed on chain.</strong> : messageOf(progress)}
      </p>
      <p className="tx-meta">
        {elapsed !== null && (
          <span className="tx-clock" title="Time since the transaction was sent">
            {formatElapsed(elapsed)}
          </span>
        )}
        {txHash !== null &&
          (onChain ? (
            <Transaction hash={txHash} compact />
          ) : (
            <CopyButton value={txHash} label="Copy transaction ID">
              Copy ID <code>{txHash.slice(0, 8)}…</code>
            </CopyButton>
          ))}
        <button className="link hide-tracker" onClick={() => publishTx(null)}>
          Hide
        </button>
      </p>
    </aside>
  );
};

/**
 * TxTracker shows the transaction that the app is sending, at the bottom of
 * the window and over every view. Only stage changes are announced, never clock ticks.
 */
export const TxTracker = () => {
  const progress = useTxProgress();
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {progress && messageOf(progress)}
      </span>
      {progress && <Tracker progress={progress} />}
    </>
  );
};
