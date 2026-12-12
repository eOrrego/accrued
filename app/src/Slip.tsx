import type { ReactNode } from "react";
import { periodPosition, type Schedule } from "./accrued";

/** What a payslip is doing, with the tone that draws it. */
export type SlipStatus = { text: string; tone: "live" | "idle" };

type Props = {
  title: ReactNode;
  status: SlipStatus;
  /** The amount and its period, above the perforation. */
  children: ReactNode;
  /** The details and the actions, below the perforation. */
  stub: ReactNode;
  wide?: boolean;
  reading?: boolean;
};

/**
 * Slip draws a payslip: a band with its title and status, the amount, a
 * perforation, and a stub with the details. The landing page, the employee's
 * payslips and the market all show payslips with it.
 */
export const Slip = ({ title, status, children, stub, wide = false, reading = false }: Props) => (
  <article className={wide ? "slip slip-wide" : "slip"}>
    <header className="slip-head">
      <span className="slip-title">{title}</span>
      <span className={`status status-${status.tone}`}>{status.text}</span>
    </header>
    <div className="slip-body" aria-hidden={reading}>{children}</div>
    <div className="perforation" />
    <div className="slip-stub" aria-hidden={reading}>{stub}</div>
  </article>
);

/** statusOf says whether the salary of `schedule` is accruing at `now`. */
export const statusOf = ({ startTime, endTime }: Schedule, now: number): SlipStatus => {
  if (now < startTime) return { text: "Not started", tone: "idle" };
  if (now < endTime) return { text: "Accruing", tone: "live" };
  return { text: "Period ended", tone: "idle" };
};

/** Ruler draws how far `now` is into the period of `schedule`, with its position in words. */
export const Ruler = ({ schedule, now }: { schedule: Schedule; now: number }) => {
  const span = schedule.endTime - schedule.startTime;
  const progress = Math.min(1, Math.max(0, (now - schedule.startTime) / span));
  return (
    <div className="ruler">
      <div
        className="ruler-track"
        role="progressbar"
        aria-label="Pay period elapsed"
        aria-valuenow={Math.floor(progress * 100)}
      >
        <div className="ruler-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      <span className="ruler-position">{periodPosition(schedule, now)}</span>
    </div>
  );
};
