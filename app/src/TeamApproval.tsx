import { useState } from "react";
import { type BuiltTx, TxBuilder } from "@meshsdk/core";
import {
  ADA,
  type Approval,
  formatAmount,
  type PayrollProvider,
  readApproval,
  type SettingsDeployment,
  type Team,
} from "accrued-off-chain";
import { decodeApproval, describeApproval, describePayroll, encodeApproval, memberLabel } from "./approvals";
import { NETWORK, submitWithWallet, type Wallet } from "./chain";
import { CopyButton, Receipt } from "./Feedback";
import { encodePayrollId } from "./payrolls";
import { formatTime } from "./shared";

/** A transaction that waits for the signatures of other members. */
export type Shared = { txHash: string; code: string; missing: string[]; until: number | null };

/** shareOf returns what the next member needs to approve `built`, which this wallet already signed. */
export const shareOf = (deployment: SettingsDeployment, built: BuiltTx): Shared => ({
  txHash: built.txHash,
  code: encodeApproval(deployment, built.partialTx),
  missing: built.missing.map(({ keyHash }) => keyHash),
  until: built.validity?.until ?? null,
});

/** ShareApproval shows the code of a transaction for the members who still have to approve it. */
export const ShareApproval = ({ team, shared }: { team: Team; shared: Shared }) => (
  <article className="card" role="status">
    <strong>Signed by this wallet. It is not sent yet.</strong>
    <p className="muted">
      Pass this code to {shared.missing.map((key) => memberLabel(team, key)).join(" and ")}. They paste it in Your
      payrolls, under Approve for a team, and the last one to approve sends it
      {shared.until === null ? "." : `, before ${formatTime(shared.until)}.`} Until then, do not send anything else
      from this wallet, or the code stops working.
    </p>
    <div className="copy">
      <input
        aria-label="Code for your team"
        readOnly
        value={shared.code}
        onFocus={(event) => event.target.select()}
      />
      <CopyButton value={shared.code} label="Copy code for your team">Copy</CopyButton>
    </div>
  </article>
);

type PickerProps = {
  /** The members other than the connected wallet, with the name to show. */
  others: { key: string; label: string }[];
  /** How many of them have to approve. */
  count: number;
  chosen: string[];
  disabled: boolean;
  onChange: (chosen: string[]) => void;
};

/**
 * ApproverPicker chooses which members approve with the connected wallet. It
 * shows nothing when no choice is left: every other member approves, or none
 * has to.
 */
export const ApproverPicker = ({ others, count, chosen, disabled, onChange }: PickerProps) => {
  if (count === 0 || count >= others.length) return null;
  return (
    <fieldset className="field approvers" disabled={disabled}>
      <legend className="label">Who approves with you, {count} of {others.length}</legend>
      {others.map(({ key, label }) => (
        <label key={key}>
          <input
            type="checkbox"
            checked={chosen.includes(key)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...chosen, key].slice(-count)
                  : chosen.filter((member) => member !== key),
              )
            }
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
};

type ApproveProps = {
  wallet: Wallet;
  provider: PayrollProvider;
  walletKeyHash: string;
  /** The payrolls this browser knows. */
  payrolls: SettingsDeployment[];
  /** Called when the last approval sends the transaction. */
  onSent: (deployment: SettingsDeployment, approval: Approval, txHash: string) => void;
};

type Received = { deployment: SettingsDeployment; built: BuiltTx; approval: Approval };

/**
 * ApproveForTeam reads the code of a transaction that another member built,
 * says what it does, and signs it with the connected wallet. The last approval
 * sends it. A transaction that does anything besides one action of the
 * payroll, or that spends from this wallet, is refused before it can be signed.
 * The code also says which payroll it is, so the view shows who runs it and
 * warns when this browser does not know it.
 */
export const ApproveForTeam = ({ wallet, provider, walletKeyHash, payrolls, onSent }: ApproveProps) => {
  const [code, setCode] = useState("");
  const [received, setReceived] = useState<Received | null>(null);
  const [shared, setShared] = useState<{ team: Team; share: Shared } | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (first: string, action: () => Promise<void>) => {
    setError(null);
    setStep(first);
    try {
      await action();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setStep(null);
    }
  };

  const read = () =>
    run("Reading the transaction", async () => {
      setReceived(null);
      setShared(null);
      setSent(null);
      const { deployment, tx } = decodeApproval(code);
      const built = await new TxBuilder({ network: NETWORK, provider }).fromCbor(tx);
      setReceived({ deployment, built, approval: readApproval(built, deployment, walletKeyHash, NETWORK) });
    });

  const approve = ({ deployment, built, approval }: Received) =>
    run(`Sign in ${wallet.name}`, async () => {
      await built.sign({ signers: wallet.api });
      if (built.missing.some(({ keyHash }) => keyHash === walletKeyHash)) {
        throw new Error(`the transaction cannot be approved because ${wallet.name} did not sign it`);
      }
      if (built.missing.length > 0 && deployment.employer.kind === "team") {
        setShared({ team: deployment.employer, share: shareOf(deployment, built) });
      } else {
        const txHash = await submitWithWallet(built, wallet, provider, setStep);
        setSent(txHash);
        onSent(deployment, approval, txHash);
      }
      setReceived(null);
      setCode("");
    });

  const summary = received && describeApproval(received.approval);
  const { until, from } = received?.built.validity ?? {};
  const known =
    received !== null &&
    payrolls.some((payroll) => encodePayrollId(payroll) === encodePayrollId(received.deployment));
  const about = received && describePayroll(received.deployment, walletKeyHash, known);
  return (
    <>
      <div className="section-head">
        <h2>Approve for a team</h2>
      </div>
      <p className="muted intro">
        When someone in your team starts a payment, they pass you a code. Paste it to see what it does before you sign.
      </p>
      <article className="card">
        <label className="field">
          <span className="label">Code from your team</span>
          <textarea
            rows={3}
            spellCheck={false}
            disabled={step !== null}
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              setReceived(null);
              setError(null);
            }}
          />
        </label>
        {received && about && summary && (
          <div className="summary">
            {about.warning && <p className="error" role="alert">{about.warning}</p>}
            <strong>{summary.title}</strong>
            <ul>
              {summary.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <ul className="muted">
              {about.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
              <li>
                Network fee: {formatAmount(received.built.fee, ADA)}, paid by who built it.
              </li>
              {from !== undefined && from > Date.now() && <li>It cannot be sent before {formatTime(from)}.</li>}
              {until !== undefined && <li>It has to be sent before {formatTime(until)}.</li>}
            </ul>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button
          disabled={step !== null || code.trim() === ""}
          onClick={() => void (received ? approve(received) : read())}
        >
          {step ?? (received ? "Approve and sign" : "See what it does")}
        </button>
      </article>
      {sent && <Receipt hash={sent}>Approved and sent on {NETWORK}.</Receipt>}
      {shared && <ShareApproval team={shared.team} shared={shared.share} />}
    </>
  );
};
