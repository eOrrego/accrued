import { type CSSProperties, Fragment, useEffect, useRef } from "react";
import { decimalsFor, wheelPositions, wholeDigitsFor } from "./wheels";

type Props = {
  /** The lovelace to show at a moment given in POSIX milliseconds. */
  valueAt: (ms: number) => number;
  /** How fast the amount grows, which sets how many decimals the meter shows. */
  lovelacePerSecond: number;
  /** The largest amount the meter has to show, which sets its whole wheels. */
  maxLovelace: number;
  size?: "hero" | "card";
  /** Rolls the wheels up from zero when the meter appears. */
  rollIn?: boolean;
};

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
const ROLL_IN_MS = 1600;

const easeOut = (t: number) => 1 - (1 - t) ** 4;

/**
 * Meter shows an amount of ADA on wheels that turn like a mechanical counter.
 * It draws `valueAt` on every animation frame without rendering React again,
 * so the amount moves smoothly between two ticks of the clock. Whole wheels
 * that still show a leading zero are dimmed.
 *
 * With reduced motion, the wheels rest on their digits and change once a
 * second.
 */
export const Meter = ({ valueAt, lovelacePerSecond, maxLovelace, size = "card", rollIn = false }: Props) => {
  const decimals = decimalsFor(lovelacePerSecond);
  const whole = wholeDigitsFor(maxLovelace);
  const strips = useRef<(HTMLSpanElement | null)[]>([]);
  const value = useRef(valueAt);
  value.current = valueAt;

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animateIntro = rollIn && !motion.matches;
    const appeared = Date.now();
    const draw = () => {
      const now = Date.now();
      const intro = animateIntro ? easeOut(Math.min(1, (now - appeared) / ROLL_IN_MS)) : 1;
      const lovelace = value.current(now) * intro;
      wheelPositions(lovelace, whole, decimals, !motion.matches).forEach((position, i) => {
        const strip = strips.current[i];
        if (!strip) return;
        strip.style.transform = `translateY(${(-position * 100) / DIGITS.length}%)`;
        const leadingZero = i < whole - 1 && lovelace < 10 ** (whole - 1 - i) * 1_000_000;
        strip.style.opacity = leadingZero ? "0.3" : "1";
      });
    };
    let frame: number;
    let timer: number;
    const stop = () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
    const tick = () => {
      draw();
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      stop();
      if (motion.matches) {
        animateIntro = false;
        draw();
        timer = window.setInterval(draw, 1000);
      } else {
        tick();
      }
    };
    start();
    motion.addEventListener("change", start);
    return () => {
      stop();
      motion.removeEventListener("change", start);
    };
  }, [whole, decimals, rollIn]);

  // Reserve room for the decimal point as well as the wheel widths and gaps.
  const widthInEm = (whole + decimals) * 0.81 + (decimals ? 0.5 : 0);
  return (
    <span
      className={`meter meter-${size}`}
      style={{ "--meter-width": widthInEm } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: whole + decimals }, (_, i) => (
        <Fragment key={i}>
          {i === whole && <span className="meter-point">.</span>}
          <span className={i >= whole ? "wheel wheel-fraction" : "wheel"}>
            <span
              className="wheel-strip"
              ref={(strip) => {
                strips.current[i] = strip;
              }}
            >
              {DIGITS.map((digit, j) => (
                <span key={j}>{digit}</span>
              ))}
            </span>
          </span>
        </Fragment>
      ))}
    </span>
  );
};
