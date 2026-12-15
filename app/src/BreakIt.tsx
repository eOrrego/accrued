import { useRef, useState } from "react";
import type { PayrollProvider, SettingsDeployment } from "accrued-off-chain";
import {
  type Attack,
  ATTACKS,
  evaluate,
  honestClaim,
  messageOf,
  type Outcome,
  readTarget,
  type Target,
  type Verdict,
  verdictOf,
} from "./attacks";
import { NETWORK } from "./chain";
import { Transaction } from "./Feedback";
import { REPOSITORY } from "./shared";
import { SHOWCASE_PAY_TX } from "./showcase";

type Props = { provider: PayrollProvider; demo: SettingsDeployment };

type Result = { verdict: Verdict; control: Outcome };

const SPEC_URL = `${REPOSITORY}/blob/main/spec/payslip.md`;
const TESTS_URL = `${REPOSITORY}/blob/main/on-chain/validators/payslip.test.ak`;

const VerdictText = ({ attack, verdict }: { attack: Attack; verdict: Verdict }) => {
  switch (verdict.kind) {
    case "rejected":
      return (
        <p className="success">
          <strong>Rejected by rule {verdict.rule}.</strong> The payslip script failed on the {attack.part}.
        </p>
      );
    case "other-script":
      return (
        <p className="error">
          A script rejected it, but on the {verdict.part}, so rule {attack.rule} is not what stopped it.
        </p>
      );
    case "accepted":
      return (
        <p className="error">
          <strong>The scripts accepted it.</strong> That is a vulnerability: please report it on GitHub.
        </p>
      );
    case "error":
      return <p className="error">No verdict, because the transaction could not be built or evaluated: {verdict.message}</p>;
  }
};

/**
 * BreakIt lets a visitor without a wallet build forbidden transactions against
 * the demo payroll on the app's network. The local evaluator runs the on-chain
 * scripts of each one, and the page shows which rule of the spec rejected it
 * and the Aiken test that covers it. Next to each attack it shows the control:
 * the honest claim of the same salary, which has to evaluate. Nothing is signed
 * or submitted.
 */
export const BreakIt = ({ provider, demo }: Props) => {
  const target = useRef<Promise<Target> | null>(null);
  const control = useRef<Promise<Outcome> | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [error, setError] = useState<string | null>(null);

  const run = async (attack: Attack) => {
    setError(null);
    setRunning(attack.id);
    try {
      target.current ??= readTarget(provider, demo, NETWORK);
      const read = await target.current;
      control.current ??= evaluate(read, honestClaim);
      const verdict = verdictOf(attack, await evaluate(read, attack.parts));
      const controlled = await control.current;
      if (!controlled.ok) control.current = null;
      setResults((current) => ({ ...current, [attack.id]: { verdict, control: controlled } }));
    } catch (cause) {
      target.current = null;
      setError(`the demo payroll cannot be read on ${NETWORK} because ${messageOf(cause)}`);
    } finally {
      setRunning(null);
    }
  };

  return (
    <section id="break-it">
      <h2>Try to break it</h2>
      <p className="muted intro">
        Each attack builds a forbidden transaction against the demo payroll on {NETWORK} and runs the
        on-chain scripts in this browser with the local evaluator. Nothing is signed or submitted. The
        fee and the collateral come, on paper, from the project's treasury address.
      </p>
      {SHOWCASE_PAY_TX !== null && (
        <p className="muted">
          The target is the salary that this payment locked: <Transaction hash={SHOWCASE_PAY_TX} compact />
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="cards">
        {ATTACKS.map((attack) => {
          const result = results[attack.id];
          return (
            <article className="card" key={attack.id} aria-busy={running === attack.id}>
              <header>
                <span className="label">{attack.title}</span>
              </header>
              <p className="muted">{attack.story}</p>
              <dl>
                <dt>Rule</dt>
                <dd>
                  <a href={SPEC_URL} target="_blank" rel="noreferrer">
                    {attack.rule}
                  </a>
                </dd>
                <dt>Aiken test</dt>
                <dd>
                  <a href={TESTS_URL} target="_blank" rel="noreferrer">
                    <code>{attack.test}</code>
                  </a>
                </dd>
              </dl>
              <p className="hint">{attack.ruleText}</p>
              <button onClick={() => void run(attack)} disabled={running !== null}>
                {running === attack.id ? "Evaluating" : result ? "Run again" : "Build and evaluate"}
              </button>
              {result && (
                <div role="status">
                  <VerdictText attack={attack} verdict={result.verdict} />
                  {(result.verdict.kind === "rejected" || result.verdict.kind === "other-script") && (
                    <pre className="evaluator">{result.verdict.message}</pre>
                  )}
                  <p className="hint">
                    {result.control.ok
                      ? "Control: the honest claim of the same salary, which spends the payslip, evaluates with the same scripts."
                      : `Control: the honest claim did not evaluate either, because ${messageOf(result.control.error)}`}
                  </p>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
