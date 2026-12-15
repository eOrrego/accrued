import { useEffect, useState } from "react";
import type { PayrollProvider } from "accrued-off-chain";
import { earnedAt, formatAda, type Schedule } from "./accrued";
import { NETWORK } from "./chain";
import { adaText } from "./employer";
import { Meter } from "./Meter";
import { PaymentFlow } from "./PaymentFlow";
import { explorer, formatDay, REPOSITORY, useNow } from "./shared";
import { exampleSchedule, readShowcase, SHOWCASE_PAY_TX, showcaseAt } from "./showcase";
import { Ruler, Slip } from "./Slip";

type Props = {
  provider: PayrollProvider;
  wallets: { key: string; name: string }[];
  connecting: boolean;
  error: string | null;
  onConnect: (key: string) => void;
};

const LACE_URL = "https://www.lace.io";
const FAUCET_URL = "https://docs.cardano.org/cardano-testnets/tools/faucet";
const READ_TIMEOUT_MS = 6000;

const lovelacePerSecond = ({ total, startTime, endTime }: Schedule) =>
  (Number(total) * 1000) / (endTime - startTime);

/**
 * Landing is what the app shows before a wallet connects: what accrued does,
 * a payslip accruing, how it works and how to try it.
 *
 * The payslip is the one the payment `SHOWCASE_PAY_TX` locked, read from the
 * chain without a wallet. While that payment is not set, cannot be read in a
 * few seconds, or its period is over, the page shows an example payslip and
 * says so.
 */
export const Landing = ({ provider, wallets, connecting, error, onConnect }: Props) => {
  const now = useNow();
  const [example] = useState(() => exampleSchedule(Date.now()));
  const [paid, setPaid] = useState<Schedule | null | undefined>(SHOWCASE_PAY_TX === null ? null : undefined);

  useEffect(() => {
    if (SHOWCASE_PAY_TX === null) return;
    let current = true;
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), READ_TIMEOUT_MS));
    void Promise.race([readShowcase(provider, SHOWCASE_PAY_TX), timeout])
      .catch(() => null)
      .then((schedule) => {
        if (current) setPaid(schedule);
      });
    return () => {
      current = false;
    };
  }, [provider]);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("revealed");
        observer.unobserve(entry.target);
      }
    });
    for (const section of document.querySelectorAll(".band")) {
      if (section.getBoundingClientRect().top >= window.innerHeight) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  const showcase = paid === undefined ? null : showcaseAt(paid, example, now);
  const schedule = showcase?.schedule ?? example;
  const rate = lovelacePerSecond(schedule);

  return (
    <>
      <section className="hero">
        <h1>Get paid every second.</h1>
        <p className="lead">
          accrued locks a salary on Cardano and releases it as it is earned. The employee claims what
          has accrued at any moment, or sells the payslip to get the rest today.
        </p>
        <div className="hero-actions">
          {wallets.length === 0 ? (
            <a className="button" href={LACE_URL} target="_blank" rel="noreferrer">
              Get the Lace wallet
            </a>
          ) : (
            wallets.map(({ key, name }) => (
              <button key={key} onClick={() => onConnect(key)} disabled={connecting}>
                {connecting ? "Connecting" : `Connect ${name}`}
              </button>
            ))
          )}
          <a className="quiet" href="#try">
            How to try it
          </a>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <Slip
        wide
        reading={showcase === null}
        title={
          showcase?.live === false
            ? `A salary of ${adaText(schedule.total)} ADA over 30 days`
            : "Payslip of the demo payroll"
        }
        status={
          showcase === null
            ? { text: `Reading ${NETWORK}`, tone: "idle" }
            : showcase.live
              ? { text: `Accruing on ${NETWORK}`, tone: "live" }
              : { text: "Example", tone: "idle" }
        }
        stub={
          <div className="facts">
            <dl>
              <dt>Salary</dt>
              <dd>{showcase && `${adaText(schedule.total)} ADA`}</dd>
              <dt>Accrues from</dt>
              <dd>{showcase && formatDay(schedule.startTime)}</dd>
              <dt>Until</dt>
              <dd>{showcase && formatDay(schedule.endTime)}</dd>
            </dl>
            {showcase?.live && SHOWCASE_PAY_TX !== null ? (
              <a href={`${explorer}/transaction/${SHOWCASE_PAY_TX}`} target="_blank" rel="noreferrer">
                See the payment on Cardanoscan
              </a>
            ) : (
              <span className="muted">Connect a wallet to see the payslips it holds.</span>
            )}
          </div>
        }
      >
        <p className="figure-label">Earned so far</p>
        <p className="figure">
          {showcase === null ? (
            <span className="meter meter-hero skeleton" />
          ) : (
            <Meter
              key={showcase.live ? "live" : "example"}
              valueAt={(ms) => earnedAt(schedule, ms)}
              lovelacePerSecond={rate}
              maxLovelace={Number(schedule.total)}
              size="hero"
              rollIn
            />
          )}
          {showcase && <span className="sr-only">{formatAda(BigInt(Math.floor(earnedAt(schedule, now))))}</span>}
          <span className="figure-unit">ADA</span>
          <span className="figure-rate">
            {showcase && `${formatAda(BigInt(Math.round(rate)))} ADA every second`}
          </span>
        </p>
        {showcase ? <Ruler schedule={schedule} now={now} /> : <div className="ruler skeleton" />}
      </Slip>

      <section className="band" id="how">
        <h2>How it works</h2>
        <PaymentFlow />
        <ol className="steps">
          <li>
            <h3>The employer pays a period</h3>
            <p>
              One transaction locks every salary in a vesting contract and mints a payslip for each
              employee.
            </p>
          </li>
          <li>
            <h3>The salary accrues every second</h3>
            <p>
              The contract releases it in proportion to the time that has passed. What nobody claims
              goes back to the employer after the period.
            </p>
          </li>
          <li>
            <h3>The employee claims it, or sells it</h3>
            <p>
              Whoever holds the payslip claims what has accrued. Selling it on the market pays the
              rest today, and the market keeps 1%.
            </p>
          </li>
        </ol>
      </section>

      <section className="band" id="try">
        <h2>Try it on {NETWORK}</h2>
        <ol className="steps">
          <li>
            <h3>Get a wallet</h3>
            <p>
              Install <a href={LACE_URL}>Lace</a> in this browser and create a wallet. The app is
              tested with Lace and connects to any CIP-30 wallet it finds.
            </p>
          </li>
          <li>
            <h3>Switch to {NETWORK} and get test ADA</h3>
            <p>
              Select {NETWORK} in the network settings of the wallet, ask the{" "}
              <a href={FAUCET_URL}>faucet</a> for test ADA and reload this page.
            </p>
          </li>
          <li>
            <h3>Pay yourself a salary</h3>
            <p>
              Connect, create a payroll and pay a period to your own address. The whole cycle takes
              about ten minutes, and the <a href={`${REPOSITORY}#try-it`}>README</a> walks through it.
            </p>
          </li>
        </ol>
      </section>

      <footer className="foot">
        <p>
          Built for the Cardano DevX Hackathon 2026 with cardano-init and the vesting and Settings
          contracts of ContractsLibrary. The contracts are not audited, so it runs with test ADA only.
        </p>
        <p>
          <a href={REPOSITORY}>Source on GitHub</a>
          <a href={`${REPOSITORY}#security`}>Security and known limits</a>
          <a href="#break-it">Try to break it</a>
        </p>
      </footer>
    </>
  );
};
