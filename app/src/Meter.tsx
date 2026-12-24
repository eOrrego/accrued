import { type CSSProperties, Fragment, useLayoutEffect, useRef } from "react";
import { describeAsset, type PayAsset } from "accrued-off-chain";
import { decimalsFor, millionthsPerUnit, wheelPositions, wholeDigitsFor } from "./wheels";

type Props = {
  /** The asset of the amount, which sets where the decimal point goes. */
  asset: PayAsset;
  /** The base units to show at a moment given in POSIX milliseconds. */
  valueAt: (ms: number) => number;
  /** How fast the amount grows, which sets how many decimals the meter shows. */
  perSecond: number;
  /** The largest amount the meter has to show, which sets its whole wheels. */
  max: number;
  size?: "hero" | "card";
  /** Rolls the wheels up from zero when the meter appears. */
  rollIn?: boolean;
};

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
const ROLL_IN_MS = 1000;

const easeOut = (t: number) => 1 - (1 - t) ** 4;

/**
 * Meter shows an amount of `asset` on wheels that turn like a mechanical counter.
 * It draws `valueAt` on every animation frame without rendering React again,
 * rolling during the intro and flipping only changed digits after it. Whole wheels
 * that still show a leading zero are dimmed.
 *
 * With reduced motion, the wheels rest on their digits and change once a
 * second.
 */
export const Meter = ({ asset, valueAt, perSecond, max, size = "card", rollIn = false }: Props) => {
  const scale = millionthsPerUnit(describeAsset(asset).decimals);
  const decimals = decimalsFor(perSecond * scale);
  const whole = wholeDigitsFor(max * scale);
  const wheels = useRef<(HTMLSpanElement | null)[]>([]);
  const value = useRef(valueAt);
  value.current = valueAt;

  const introduced = useRef(false);
  useLayoutEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animateIntro = rollIn && !introduced.current && !motion.matches;
    let appeared = performance.now();
    let pausedAt = appeared;
    const previous: number[] = [];
    const draw = () => {
      const now = Date.now();
      const intro = animateIntro ? easeOut(Math.min(1, (performance.now() - appeared) / ROLL_IN_MS)) : 1;
      if (intro === 1) introduced.current = true;
      const millionths = value.current(now) * scale * intro;
      wheelPositions(millionths, whole, decimals, intro < 1).forEach((position, i) => {
        const wheel = wheels.current[i];
        if (!wheel) return;
        const leadingZero = i < whole - 1 && millionths < 10 ** (whole - 1 - i) * 1_000_000;
        const opacity = leadingZero ? "0.3" : "1";
        if (previous[i] === position && wheel.style.opacity === opacity) return;
        const flap = wheel.lastElementChild as HTMLSpanElement;
        if (intro === 1 && !motion.matches && previous[i] !== undefined) {
          flap.classList.toggle("alternate");
          flap.classList.add("flipping");
        }
        previous[i] = position;
        wheel.style.opacity = opacity;
        const transform = `translateY(${(-position * 100) / DIGITS.length}%)`;
        for (const strip of wheel.querySelectorAll<HTMLElement>(".wheel-strip")) {
          strip.style.transform = transform;
        }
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
      if (introduced.current && perSecond === 0) {
        timer = window.setInterval(draw, 1000);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      stop();
      if (document.hidden) return;
      if (motion.matches) {
        animateIntro = false;
        draw();
        timer = window.setInterval(draw, 1000);
      } else {
        tick();
      }
    };
    const visibility = () => {
      if (document.hidden) {
        pausedAt = performance.now();
        stop();
      } else {
        appeared += performance.now() - pausedAt;
        previous.length = 0;
        start();
      }
    };
    start();
    document.addEventListener("visibilitychange", visibility);
    motion.addEventListener("change", start);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", visibility);
      motion.removeEventListener("change", start);
    };
  }, [whole, decimals, rollIn, perSecond, scale]);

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
            <span ref={(wheel) => { wheels.current[i] = wheel; }}>
              {["upper", "flap"].map((half) => (
                <span key={half} className={half}>
                  <span className="wheel-strip">
                    {DIGITS.map((digit, j) => <span key={j}>{digit}</span>)}
                  </span>
                </span>
              ))}
            </span>
          </span>
        </Fragment>
      ))}
    </span>
  );
};
