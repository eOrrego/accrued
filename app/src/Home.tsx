import { useState } from "react";
import { launchPayroll, type PayrollProvider, type SettingsDeployment } from "accrued-off-chain";
import { NETWORK, submitWithWallet, type Wallet } from "./chain";
import { APPLY_DELAY_MS, readPayrollParams } from "./employer";
import { preview } from "./Feedback";
import { encodePayrollId, type PayrollTag, tagPayrolls } from "./payrolls";

type Props = {
  wallet: Wallet;
  provider: PayrollProvider;
  payrolls: SettingsDeployment[];
  demo: SettingsDeployment;
  walletKeyHash: string;
  onOpen: (deployment: SettingsDeployment) => void;
  onCreated: (deployment: SettingsDeployment) => void;
};

const TAG_NOTES: Record<PayrollTag, string> = {
  Yours: "This wallet is its employer.",
  "Shared with you": "Opened from a payroll link.",
  Demo: "The payroll this project deployed. Only its employer pays from it.",
};

/**
 * Home creates a payroll owned by the connected wallet, opens the demo
 * payroll, and lists the payrolls this browser knows. Creating a payroll
 * launches its Settings instance and registers its payslip credential in one
 * transaction.
 */
export const Home = ({ wallet, provider, payrolls, demo, walletKeyHash, onOpen, onCreated }: Props) => {
  const [maxAda, setMaxAda] = useState("1000");
  const [windowMinutes, setWindowMinutes] = useState("2");
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rules = preview(() => readPayrollParams(maxAda, windowMinutes));
  const invalidMax = rules.error?.includes("max per payslip");
  const invalidWindow = rules.error?.includes("claim window");

  const create = async () => {
    setError(null);
    let params;
    try {
      params = readPayrollParams(maxAda, windowMinutes);
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    setStep("Building the payroll");
    try {
      const { built, deployment } = await launchPayroll({
        provider,
        wallet: wallet.api,
        network: NETWORK,
        applyDelay: APPLY_DELAY_MS,
        params,
      });
      await submitWithWallet(built, wallet, provider, setStep);
      onCreated(deployment);
    } catch (cause) {
      setError(`the payroll cannot be created because ${(cause as Error).message}`);
    } finally {
      setStep(null);
    }
  };

  return (
    <section>
      <h2>Create your payroll</h2>
      <p className="muted intro">
        A payroll holds the rules of your payments. Once it exists, you pay a period to one or more
        addresses, yours included.
      </p>
      <article className="card">
        <p className="muted">
          Only this wallet can pay periods, change the payroll and recover unclaimed salary.
        </p>
        <label className="field">
          <span className="label">Maximum salary per payslip, in ADA</span>
          <input
            inputMode="decimal"
            disabled={step !== null}
            aria-invalid={invalidMax}
            aria-describedby={invalidMax ? "rules-error" : undefined}
            value={maxAda}
            onChange={(event) => {
              setError(null);
              setMaxAda(event.target.value);
            }}
          />
        </label>
        <label className="field">
          <span className="label">Minutes employees keep to claim after a period ends</span>
          <input
            inputMode="numeric"
            disabled={step !== null}
            aria-invalid={invalidWindow}
            aria-describedby={invalidWindow ? "rules-error" : undefined}
            value={windowMinutes}
            onChange={(event) => {
              setError(null);
              setWindowMinutes(event.target.value);
            }}
          />
        </label>
        {rules.error && (
          <p className="error" id="rules-error">
            {invalidMax ? "Enter more than 0 ADA with up to 6 decimal places." : "Enter a whole number of minutes above 0."}
          </p>
        )}
        <p className="summary">
          Creating this payroll requires a <strong>non-refundable 2 ADA deposit</strong> plus the network fee.
          You fund salaries when you pay a period.
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <button onClick={() => void create()} disabled={step !== null || rules.error !== null}>
          {step ?? "Create your payroll"}
        </button>
      </article>

      <div className="section-head">
        <h2>Payrolls in this browser</h2>
        <button className="link" onClick={() => onOpen(demo)} disabled={step !== null}>
          Open the demo payroll
        </button>
      </div>
      <div className="cards">
        {tagPayrolls(payrolls, demo, walletKeyHash).map(({ deployment, tag }) => {
          const id = encodePayrollId(deployment);
          return (
            <article className="card" key={id}>
              <header>
                <span className="label">{tag}</span>
                <code title={id}>{deployment.seedUtxo.txHash.slice(0, 16)}…</code>
              </header>
              <p className="muted">{TAG_NOTES[tag]}</p>
              <button
                aria-label={`Open ${tag} payroll ${deployment.seedUtxo.txHash.slice(0, 16)}`}
                onClick={() => onOpen(deployment)}
                disabled={step !== null}
              >
                Open
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
};
