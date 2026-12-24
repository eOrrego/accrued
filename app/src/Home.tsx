import { useState } from "react";
import { deserializeAddress } from "@meshsdk/core";
import {
  ADA,
  type Approval,
  describeAsset,
  launchPayroll,
  MAX_TEAM_MEMBERS,
  type PayrollProvider,
  PREPROD_ASSETS,
  registerTeam,
  type SettingsDeployment,
  type Team,
  TUSDM,
  unitOf,
} from "accrued-off-chain";
import { ApproveForTeam, ApproverPicker, ShareApproval, type Shared, shareOf } from "./TeamApproval";
import { approversWith, readTeam } from "./approvals";
import { isRegistered, NETWORK, submitWithWallet, type Wallet } from "./chain";
import { APPLY_DELAY_MS, readPayrollParams, sellable, WINDOW_OPTIONS } from "./employer";
import { preview } from "./Feedback";
import { encodePayrollId, type PayrollTag, tagPayrolls } from "./payrolls";
import { shortAddress, TUSDM_FAUCET_URL } from "./shared";

type Props = {
  wallet: Wallet;
  provider: PayrollProvider;
  payrolls: SettingsDeployment[];
  demo: SettingsDeployment;
  walletAddress: string;
  walletKeyHash: string;
  onOpen: (deployment: SettingsDeployment) => void;
  onCreated: (deployment: SettingsDeployment) => void;
  /** Called when this wallet sends a transaction that its team approved. */
  onApproved: (deployment: SettingsDeployment, approval: Approval, txHash: string) => void;
};

const TAG_NOTES: Record<PayrollTag, string> = {
  Yours: "This wallet runs it alone.",
  "Your team": "A team runs it, and this wallet is a member.",
  "Shared with you": "Opened from a payroll link.",
  Demo: "The payroll this project deployed. Only its employer pays from it.",
};

/**
 * Home creates a payroll run by the connected wallet or by its team, approves
 * the transactions of a team, opens the demo payroll, and lists the payrolls
 * this browser knows. Creating a payroll launches its Settings instance and
 * registers its payslip credential in one transaction. A team registers its
 * own credential in another one before its first payroll.
 */
export const Home = ({
  wallet,
  provider,
  payrolls,
  demo,
  walletAddress,
  walletKeyHash,
  onOpen,
  onCreated,
  onApproved,
}: Props) => {
  const [unit, setUnit] = useState(unitOf(TUSDM));
  const [maxText, setMaxText] = useState("1000");
  const [windowMs, setWindowMs] = useState<number>(WINDOW_OPTIONS[0].ms);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [withTeam, setWithTeam] = useState(false);
  const [members, setMembers] = useState<string[]>([""]);
  const [required, setRequired] = useState(2);
  const [chosen, setChosen] = useState<string[]>([]);
  const [shared, setShared] = useState<{ team: Team; share: Shared; deployment: SettingsDeployment } | null>(null);

  const typed = members.filter((member) => member.trim() !== "").length;
  const team = withTeam && typed > 0 ? preview(() => readTeam(walletAddress, members, required, NETWORK)) : null;
  const approvers = team?.value ? approversWith(team.value, walletKeyHash, chosen) : undefined;

  const payAsset = PREPROD_ASSETS.find((asset) => unitOf(asset) === unit) ?? ADA;
  const { ticker, decimals } = describeAsset(payAsset);
  const rules = preview(() => readPayrollParams(maxText, windowMs, payAsset));

  const create = async () => {
    setError(null);
    setShared(null);
    let params;
    let employer: Team | undefined;
    try {
      params = readPayrollParams(maxText, windowMs, payAsset);
      if (withTeam) employer = readTeam(walletAddress, members, required, NETWORK);
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    const input = { provider, wallet: wallet.api, network: NETWORK, approvers };
    try {
      if (employer && !(await isRegistered(provider, employer))) {
        setStep("Building the registration of the team");
        await submitWithWallet(await registerTeam({ ...input, team: employer }), wallet, provider, (next) =>
          setStep(`Team, 1 of 2: ${next}`),
        );
      }
      setStep("Building the payroll");
      const { built, deployment } = await launchPayroll({
        ...input,
        applyDelay: APPLY_DELAY_MS,
        params,
        employer,
      });
      if (employer && employer.required > 1) {
        setStep(`Sign in ${wallet.name}`);
        await built.sign();
        setShared({ team: employer, share: shareOf(deployment, built), deployment });
        return;
      }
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
        <label className="field">
          <span className="label">Who approves payments</span>
          <select
            disabled={step !== null}
            value={withTeam ? "team" : "wallet"}
            onChange={(event) => {
              setError(null);
              setWithTeam(event.target.value === "team");
            }}
          >
            <option value="wallet">Only this wallet</option>
            <option value="team">A team, with several signatures</option>
          </select>
        </label>
        <p className="hint">
          {withTeam
            ? "Paying a period, changing the payroll and recovering unclaimed salary each need the approvals you choose. The members cannot change later."
            : "Only this wallet can pay periods, change the payroll and recover unclaimed salary."}
        </p>
        {withTeam && (
          <>
            {members.map((member, i) => (
              <label className="field" key={i}>
                <span className="label">Teammate {i + 1} · {NETWORK} address</span>
                <input
                  value={member}
                  disabled={step !== null}
                  onChange={(event) => {
                    setError(null);
                    setMembers((current) => current.map((old, at) => (at === i ? event.target.value : old)));
                  }}
                />
              </label>
            ))}
            <p className="actions">
              <button
                className="link"
                disabled={step !== null || members.length + 1 >= MAX_TEAM_MEMBERS}
                onClick={() => setMembers((current) => [...current, ""])}
              >
                Add a teammate
              </button>
            </p>
            <label className="field">
              <span className="label">Approvals each action needs</span>
              <select
                disabled={step !== null}
                value={required}
                onChange={(event) => setRequired(Number(event.target.value))}
              >
                {Array.from({ length: Math.max(2, typed + 1) }, (_, i) => i + 1).map((count) => (
                  <option key={count} value={count}>
                    {count} of {Math.max(2, typed + 1)}
                  </option>
                ))}
              </select>
            </label>
            {team?.value && (
              <ApproverPicker
                others={members.flatMap((member) => {
                  const key = member.trim() && deserializeAddress(member.trim()).pubKeyHash;
                  return key ? [{ key, label: shortAddress(member.trim()) }] : [];
                })}
                count={required - 1}
                chosen={(approvers ?? []).filter((key) => key !== walletKeyHash)}
                disabled={step !== null}
                onChange={setChosen}
              />
            )}
            {team?.error && <p className="error">{team.error}</p>}
          </>
        )}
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
          {withTeam && " The first payroll of a team needs another 2 ADA to register the team. "}
          You fund salaries when you pay a period.
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <button onClick={() => void create()} disabled={step !== null || rules.error !== null || (withTeam && !team?.value)}>
          {step ?? "Create your payroll"}
        </button>
      </article>
      {shared && (
        <>
          <ShareApproval team={shared.team} shared={shared.share} />
          <button className="link" onClick={() => onCreated(shared.deployment)}>
            Your team sent it? Open the payroll
          </button>
        </>
      )}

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
              <p className="muted">
                {TAG_NOTES[tag]}
                {tag === "Your team" &&
                  deployment.employer.kind === "team" &&
                  ` ${deployment.employer.required} of ${deployment.employer.members.length} approve.`}
              </p>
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
      <ApproveForTeam
        wallet={wallet}
        provider={provider}
        walletKeyHash={walletKeyHash}
        payrolls={payrolls}
        onSent={onApproved}
      />
    </section>
  );
};
