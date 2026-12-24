import { useState } from "react";
import {
  ADA,
  describeAsset,
  launchPayroll,
  type PayrollProvider,
  PREPROD_ASSETS,
  type SettingsDeployment,
  TUSDM,
  unitOf,
} from "accrued-off-chain";
import { NETWORK, submitWithWallet, type Wallet } from "./chain";
import { APPLY_DELAY_MS, readPayrollParams, sellable, WINDOW_OPTIONS } from "./employer";
import { preview } from "./Feedback";
import { encodePayrollId, type PayrollTag, tagPayrolls } from "./payrolls";
import { TUSDM_FAUCET_URL } from "./shared";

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
  const [unit, setUnit] = useState(unitOf(TUSDM));
  const [maxText, setMaxText] = useState("1000");
  const [windowMs, setWindowMs] = useState<number>(WINDOW_OPTIONS[0].ms);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const payAsset = PREPROD_ASSETS.find((asset) => unitOf(asset) === unit) ?? ADA;
  const { ticker, decimals } = describeAsset(payAsset);
  const rules = preview(() => readPayrollParams(maxText, windowMs, payAsset));

  const create = async () => {
    setError(null);
    let params;
    try {
      params = readPayrollParams(maxText, windowMs, payAsset);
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
          <span className="label">Pay salaries in</span>
          <select
            disabled={step !== null}
            value={unit}
            onChange={(event) => {
              setError(null);
              setUnit(event.target.value);
            }}
          >
            {[TUSDM, ...PREPROD_ASSETS.filter((asset) => asset !== TUSDM)].map((asset) => (
              <option key={unitOf(asset)} value={unitOf(asset)}>
                {asset.ticker}
              </option>
            ))}
          </select>
        </label>
        {payAsset === TUSDM && (
          <p className="hint">
            tUSDM is the test version of the USDM stablecoin.{" "}
            <a href={TUSDM_FAUCET_URL} target="_blank" rel="noreferrer">Get some for this wallet</a> before you pay.
            Its faucet can take hours. To try accrued now, choose ADA.
          </p>
        )}
        <label className="field">
          <span className="label">Maximum salary per payslip, in {ticker}</span>
          <input
            inputMode="decimal"
            disabled={step !== null}
            aria-invalid={rules.error !== null}
            aria-describedby={rules.error ? "rules-error" : undefined}
            value={maxText}
            onChange={(event) => {
              setError(null);
              setMaxText(event.target.value);
            }}
          />
        </label>
        <label className="field">
          <span className="label">Time employees keep to claim after a period ends</span>
          <select
            disabled={step !== null}
            value={windowMs}
            onChange={(event) => {
              setError(null);
              setWindowMs(Number(event.target.value));
            }}
          >
            {WINDOW_OPTIONS.map(({ label, ms }) => (
              <option key={ms} value={ms}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!sellable(windowMs) && (
          <p className="hint">
            Payslips of this payroll cannot be sold: the market asks for at least 7 days to claim.
          </p>
        )}
        {rules.error && (
          <p className="error" id="rules-error">
            Enter more than 0 {ticker} with up to {decimals} decimal places.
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
