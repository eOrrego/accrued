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
  const elapsed = Math.max(0, Math.min(span, now - schedule.startTime));
  const progress = span > 0 ? elapsed / span : 0;
  // Match the clock label, with bounded subdivisions for long or sub-hour periods.
  const day = 86_400_000;
  const count = span >= 2 * day ? Math.ceil(span / day) : Math.ceil(span / 60_000);
  const segments = Math.max(1, Math.min(60, count));
  const duration = span >= 2 * day && count <= 60 ? day : span / segments;
  return (
    <div className="ruler">
      <div
        className="ruler-track"
        role="progressbar"
        aria-label="Pay period elapsed"
        aria-valuenow={Math.floor(progress * 100)}
      >
        {Array.from({ length: segments }, (_, i) => {
          const length = Math.min(duration, span - i * duration);
          const fill = length > 0 ? Math.max(0, Math.min(1, (elapsed - i * duration) / length)) : 0;
          return (
            <span
              key={i}
              className={fill > 0 && fill < 1 ? "current" : undefined}
              style={{ flexGrow: length / (duration || 1) }}
            >
              <span className="ruler-fill" style={{ transform: `scaleX(${fill})` }} />
            </span>
          );
        })}
      </div>
      <span className="ruler-position">{periodPosition(schedule, now)}</span>
    </div>
  );
};
