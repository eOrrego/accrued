import { useEffect, useState, type ReactNode } from "react";
import { explorer } from "./shared";

type CopyProps = {
  value: string;
  label: string;
  children: ReactNode;
  className?: string;
};

export const CopyButton = ({ value, label, children, className = "link" }: CopyProps) => {
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 3000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed");
    }
  };

  return (
    <button
      type="button"
      className={className}
      title={value.length > 200 ? label : value}
      aria-label={feedback || label}
      onClick={() => void copy()}
    >
      {!feedback && children}
      <span role="status">{feedback}</span>
    </button>
  );
};

export const Transaction = ({ hash, compact = false }: { hash: string; compact?: boolean }) => (
  <span className="transaction">
    <a href={`${explorer}/transaction/${hash}`} target="_blank" rel="noreferrer" title={hash}>
      {compact ? <code>{hash.slice(0, 12)}…</code> : "See the transaction"}
    </a>
    <CopyButton key={hash} label="Copy ID of transaction" value={hash}>Copy ID</CopyButton>
  </span>
);

export const Receipt = ({ hash, children }: { hash: string; children: ReactNode }) => (
  <div className="success">
    <strong>{children}</strong>
    <Transaction hash={hash} />
  </div>
);

export const Reading = ({ children }: { children: ReactNode }) => (
  <div className="reading" role="status">
    {children}
    <span className="skeleton" />
    <span className="skeleton" />
  </div>
);

/** Preview the existing form reader without changing submission-time checks. */
export const preview = <T,>(read: () => T) => {
  try {
    return { value: read(), error: null };
  } catch (cause) {
    return { value: null, error: (cause as Error).message };
  }
};
