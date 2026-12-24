import { useCallback, useEffect, useMemo, useState } from "react";
import { type BuiltTx, serializeRewardAddress } from "@meshsdk/core";
import {
  describeAsset,
  formatAmount,
  isAda,
  isMember,
  maxEmployees,
  Payroll,
  type PayrollParams,
  type PayrollProvider,
  quantityIn,
  type Recoverable,
  type SettingsDeployment,
  type SettingsState,
  TOKEN_LOCK_LOVELACE,
  ADA,
} from "accrued-off-chain";
import { ApproverPicker, ShareApproval, type Shared, shareOf } from "./TeamApproval";
import { approversWith, memberLabel, teamText } from "./approvals";
import { NETWORK, submitWithWallet, type Wallet, withReadRetry } from "./chain";
import {
  durationText,
  type EmployeeRow,
  PERIOD_OPTIONS,
  payBlocked,
  readEmployees,
  sellable,
} from "./employer";
import { CopyButton, preview, Reading, Receipt, Transaction } from "./Feedback";
import { encodePayrollId } from "./payrolls";
import { type PaidPeriod, periodsOf, rememberPeriod } from "./periods";
import { formatTime, useNow } from "./shared";

type Props = {
  wallet: Wallet;
  provider: PayrollProvider;
  deployment: SettingsDeployment;
  walletAddress: string;
  walletKeyHash: string;
  onBack: () => void;
  /** Takes the employer to its payslips after it paid its own address. */
  onPaid: () => void;
};

type Status = { state: SettingsState; registered: boolean | null };

/** A period with what is left to recover from it, or null while its payment is not on chain. */
type PeriodRow = { period: PaidPeriod; left: Recoverable[] | null };

const BLANK_ROW: EmployeeRow = { address: "", amount: "" };

const describeParams = ({ paused, maxPerPayslip, minClaimWindow, payAsset }: PayrollParams) =>
  `${paused ? "paused" : "running"}, at most ${formatAmount(maxPerPayslip, payAsset)} per payslip, ` +
  `${durationText(minClaimWindow)} to claim after a period ends` +
  (sellable(minClaimWindow) ? "" : ", so its payslips cannot be sold");

const keyOf = ({ instance }: Recoverable) => `${instance.input.txHash}#${instance.input.outputIndex}`;

/**
 * EmployerView shows one payroll: its parameters with any pending change,
 * whether its payslip credential is registered, and the link to share with
 * employees. The employer pauses and resumes its payments, pays a period from it
 * to one or more employees and recovers what each period left unclaimed once its
 * recovery time passes. When
 * a team runs the payroll, each of those is signed here and shared with the
 * members who still have to approve it.
 * Periods are listed when this browser paid them.
 */
export const EmployerView = ({
  wallet,
  provider,
  deployment,
  walletAddress,
  walletKeyHash,
  onBack,
  onPaid,
}: Props) => {
  const now = useNow();
  const payrollId = encodePayrollId(deployment);
  const isEmployer = isMember(deployment.employer, walletKeyHash);
  const team = deployment.employer.kind === "team" ? deployment.employer : null;
  const [chosen, setChosen] = useState<string[]>([]);
  const [shared, setShared] = useState<Shared | null>(null);
  const others = (team?.members ?? []).filter((member) => member !== walletKeyHash);
  const shareLink = `${window.location.origin}${window.location.pathname}?payroll=${payrollId}`;
  const payroll = useMemo(
    () =>
      new Payroll({
        provider,
        wallet: wallet.api,
        network: NETWORK,
        deployment,
        approvers: team ? approversWith(team, walletKeyHash, chosen) : undefined,
      }),
    [provider, wallet, deployment, team, walletKeyHash, chosen],
  );
  const [status, setStatus] = useState<Status | null>(null);
  const [periods, setPeriods] = useState<PeriodRow[] | null>(null);
  const [rows, setRows] = useState<EmployeeRow[]>([BLANK_ROW]);
  const [periodMs, setPeriodMs] = useState<number>(PERIOD_OPTIONS[0].ms);
  const [busy, setBusy] = useState<{ key: string; step: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ label: string; txHash: string; own?: boolean } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const state = await withReadRetry(() => payroll.settings.read());
      const rewardAddress = serializeRewardAddress(payroll.policy, true, NETWORK === "mainnet" ? 1 : 0);
      const registered = await provider.fetchAccountInfo(rewardAddress).then(
        (account) => account.active,
        () => null,
      );
      setStatus({ state, registered });
      const stored = periodsOf(window.localStorage, payrollId);
      setPeriods(
        await Promise.all(
          stored.map(async (period) => {
            const waiting =
              period.approveBy !== undefined &&
              (await provider.fetchUTxOs(period.txHash).catch(() => [])).length === 0;
            const left = waiting ? null : await withReadRetry(() => payroll.recoverable(period.txHash));
            return { period, left };
          }),
        ),
      );
    } catch (cause) {
      setError(`the payroll cannot be read because ${(cause as Error).message}`);
    }
  }, [payroll, payrollId, provider]);

  useEffect(() => {
    void load();
  }, [load]);

  /** refresh reads the payroll again, and drops the code of a transaction that the team already sent. */
  const refresh = async () => {
    await load();
    if (shared === null) return;
    const sent = (await provider.fetchUTxOs(shared.txHash).catch(() => [])).length > 0;
    if (sent) setShared((current) => (current === shared ? null : current));
  };

  const setRow = (index: number, change: Partial<EmployeeRow>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));

  /**
   * share signs `built` and shows its code when other members have to approve
   * it. It returns false, without signing, when this wallet is enough.
   */
  const share = async (built: BuiltTx, key: string): Promise<boolean> => {
    if (team === null || team.required === 1) return false;
    setBusy({ key, step: `Sign in ${wallet.name}` });
    await built.sign();
    setShared(shareOf(deployment, built));
    return true;
  };

  const pay = async () => {
    if (status === null) return;
    setError(null);
    setDone(null);
    let employees;
    try {
      employees = readEmployees(rows, status.state.params, NETWORK, maxEmployees(deployment.employer));
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    setShared(null);
    setBusy({ key: "pay", step: "Building the payment" });
    try {
      const { built, slips } = await payroll.pay(employees, { periodMs });
      const remember = (txHash: string, approveBy?: number) =>
        rememberPeriod(window.localStorage, {
          payrollId,
          txHash,
          paidAt: Date.now(),
          endTime: slips[0]?.datum.endTime ?? Date.now() + periodMs,
          asset: status.state.params.payAsset,
          employees: employees.map(({ address, amount }) => ({ address, amount: amount.toString() })),
          approveBy,
        });
      if (await share(built, "pay")) {
        remember(built.txHash, built.validity?.until);
        setRows([BLANK_ROW]);
        await load();
        return;
      }
      const txHash = await submitWithWallet(
        built,
        wallet,
        provider,
        (step) => setBusy({ key: "pay", step }),
        remember,
      );
      setDone({
        label: "Paid",
        txHash,
        own: employees.some((employee) => employee.address === walletAddress),
      });
      setRows([BLANK_ROW]);
      await load();
    } catch (cause) {
      setError(`the period cannot be paid because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  /** act builds, signs and sends an action other than a payment, or shares it with the team. */
  const act = async (key: string, build: () => Promise<BuiltTx>, label: string, failure: string) => {
    setError(null);
    setDone(null);
    setShared(null);
    setBusy({ key, step: "Building the transaction" });
    try {
      const built = await build();
      if (await share(built, key)) return;
      const txHash = await submitWithWallet(built, wallet, provider, (step) => setBusy({ key, step }));
      setDone({ label, txHash });
      await load();
    } catch (cause) {
      setError(`${failure} because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const recover = (item: Recoverable) =>
    act(keyOf(item), () => payroll.recover(item), "Recovered", "the salary cannot be recovered");

  const togglePause = ({ params }: SettingsState) =>
    act(
      "propose",
      async () => (await payroll.settings.proposeParams({ ...params, paused: !params.paused })).built,
      "Proposed",
      "the change cannot be proposed",
    );

  const applyChange = () =>
    act("apply", () => payroll.settings.apply(), "Applied", "the change cannot be applied");

  const blocked = status === null ? null : payBlocked(status, isEmployer);

  const payment = useMemo(() => {
    if (!status || blocked || rows.every(({ address, amount }) => !address.trim() && !amount.trim())) return null;
    return preview(() => readEmployees(rows, status.state.params, NETWORK, maxEmployees(deployment.employer)));
  }, [status, blocked, rows, deployment]);
  const invalid = payment?.error?.match(/field "(address|amount)" of employee (\d+)/);
  const invalidRow = Number(invalid?.[2]) - 1;
  const payAsset = status?.state.params.payAsset ?? ADA;
  const { ticker, decimals } = describeAsset(payAsset);
  const duration = PERIOD_OPTIONS.find(({ ms }) => ms === periodMs)?.label;

  return (
    <section>
      <div className="section-head">
        <h2>Payroll</h2>
        <span>
          <button className="link" onClick={() => void refresh()} disabled={busy !== null}>
            Refresh
          </button>{" "}
          <button className="link" onClick={onBack} disabled={busy !== null}>
            All payrolls
          </button>
        </span>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {done && (
        <div className="result">
          <Receipt hash={done.txHash}>{done.label} on {NETWORK}.</Receipt>
          {done.own && (
            <button className="link" onClick={onPaid}>
              Watch it accrue in Your payslips
            </button>
          )}
        </div>
      )}

      <article className="card">
        {status === null ? (
          error ? <p>Refresh to retry the payroll read.</p> : <Reading>Reading the payroll…</Reading>
        ) : (
          <dl>
            <dt>Parameters</dt>
            <dd>{describeParams(status.state.params)}</dd>
            {status.state.pending && (
              <>
                <dt>Pending change</dt>
                <dd>
                  {describeParams(status.state.pending.params)}, from{" "}
                  {formatTime(status.state.pending.applyAfter)}
                </dd>
              </>
            )}
            <dt>Payslip credential</dt>
            <dd>
              {status.registered === true
                ? "registered"
                : status.registered === false
                  ? "not registered"
                  : "not found"}
            </dd>
            <dt>Employer</dt>
            <dd>
              {deployment.employer.kind === "team" ? (
                `a team where ${teamText(deployment.employer, walletKeyHash)}`
              ) : isEmployer ? (
                "this wallet"
              ) : (
                <code>{deployment.employer.hash.slice(0, 16)}…</code>
              )}
            </dd>
          </dl>
        )}
        {team && isEmployer && (
          <ApproverPicker
            others={others.map((key) => ({ key, label: memberLabel(team, key) }))}
            count={team.required - 1}
            chosen={payroll.approvers.filter((member) => member !== walletKeyHash)}
            disabled={busy !== null}
            onChange={setChosen}
          />
        )}
        {status && isEmployer && (
          <p className="actions">
            {status.state.pending && now >= status.state.pending.applyAfter && (
              <button className="link" onClick={() => void applyChange()} disabled={busy !== null}>
                {busy?.key === "apply" ? busy.step : "Apply the pending change"}
              </button>
            )}
            {status.state.pending?.params.paused !== !status.state.params.paused && (
              <button className="link" onClick={() => void togglePause(status.state)} disabled={busy !== null}>
                {busy?.key === "propose"
                  ? busy.step
                  : status.state.params.paused
                    ? "Propose to resume payments"
                    : "Propose to pause payments"}
              </button>
            )}
          </p>
        )}
        <div className="field">
          <label className="label" htmlFor="share-link">Link for employees</label>
          <div className="copy">
            <input id="share-link" readOnly value={shareLink} onFocus={(event) => event.target.select()} />
            <CopyButton value={shareLink} label="Copy link for employees">Copy</CopyButton>
          </div>
        </div>
      </article>

      {team && shared && <ShareApproval team={team} shared={shared} />}

      <h3>Pay a period</h3>
      <p className="muted intro">
        Each address gets a payslip, and its salary accrues over the period you choose. Add your own
        address to watch one accrue in Your payslips.
      </p>
      <article className="card">
        {rows.map((row, i) => (
          <div className="employee" key={i}>
            <label className="field">
              <span className="label">Employee {i + 1} · {NETWORK} address</span>
              <input
                placeholder={`Address of employee ${i + 1}`}
                value={row.address}
                disabled={busy !== null}
                aria-invalid={invalid?.[1] === "address" && invalidRow === i}
                aria-describedby={invalidRow === i ? "payment-summary" : undefined}
                onChange={(event) => setRow(i, { address: event.target.value })}
              />
            </label>
            <label className="field salary">
              <span className="label">Salary{status && ` in ${ticker}`}<span className="sr-only"> for employee {i + 1}</span></span>
              <input
                className="amount"
                placeholder={status ? ticker : ""}
                inputMode="decimal"
                value={row.amount}
                disabled={busy !== null}
                aria-invalid={invalid?.[1] === "amount" && invalidRow === i}
                aria-describedby={invalidRow === i ? "payment-summary" : undefined}
                onChange={(event) => setRow(i, { amount: event.target.value })}
              />
            </label>
          </div>
        ))}
        <p className="actions">
          <button
            className="link"
            disabled={busy !== null}
            onClick={() => setRows((current) => [...current, BLANK_ROW])}
          >
            Add an employee
          </button>
          <button
            className="link"
            disabled={busy !== null}
            onClick={() =>
              setRows((current) =>
                current[0]?.address.trim() === ""
                  ? [{ ...current[0], address: walletAddress }, ...current.slice(1)]
                  : [...current, { address: walletAddress, amount: "" }],
              )
            }
          >
            Add my address
          </button>
        </p>
        <label className="field">
          <span className="label">Accrues over</span>
          <select
            disabled={busy !== null}
            value={periodMs}
            onChange={(event) => setPeriodMs(Number(event.target.value))}
          >
            {PERIOD_OPTIONS.map(({ label, ms }) => (
              <option key={ms} value={ms}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p className={payment?.error ? "error" : "summary"} id="payment-summary" aria-live="polite">
          {status === null ? (
            error ? "Refresh to load the payroll before paying." : "Waiting for the payroll rules."
          ) : blocked ? (
            blocked
          ) : payment?.value ? (
            <>
              Lock <strong>{formatAmount(payment.value.reduce((sum, entry) => sum + entry.amount, 0n), payAsset)}</strong>{" "}
              across {payment.value.length} {payment.value.length === 1 ? "payslip" : "payslips"} for {duration}.
              {!isAda(payAsset) &&
                ` Each salary also holds ${formatAmount(TOKEN_LOCK_LOVELACE, ADA)}, which goes to whoever takes the last of it.`}{" "}
              Accrual starts one minute after {team && team.required > 1 ? "you sign, and your team has an hour to approve" : "payment"}.
              Network fees apply.
            </>
          ) : !payment ? (
            "Add an address and a salary to pay. Accrual starts one minute after payment."
          ) : invalid?.[1] === "address" ? (
            `Enter a ${NETWORK} address for employee ${invalid[2]}.`
          ) : invalid?.[1] === "amount" ? (
            `Enter more than 0 and at most ${formatAmount(status.state.params.maxPerPayslip, payAsset)} for employee ${invalid[2]}. Use up to ${decimals} decimal places.`
          ) : (
            payment.error
          )}
        </p>
        <button onClick={() => void pay()} disabled={busy !== null || !payment?.value} aria-describedby="payment-summary">
          {busy?.key === "pay" ? busy.step : "Pay"}
        </button>
      </article>

      <h3>Periods paid from this browser</h3>
      {periods === null && !error && <Reading>Checking previous payments…</Reading>}
      {periods?.length === 0 && <p className="muted">Your first payment from this browser will appear here.</p>}
      <div className="cards">
        {periods?.map(({ period, left }) => {
          const total = period.employees.reduce((sum, e) => sum + BigInt(e.amount), 0n);
          return (
            <article className="card" key={period.txHash}>
              <header>
                <span className="label">Period</span>
                <Transaction hash={period.txHash} compact />
              </header>
              <dl>
                <dt>Paid</dt>
                <dd>
                  {formatAmount(total, period.asset)} to {period.employees.length}{" "}
                  {period.employees.length === 1 ? "employee" : "employees"}
                </dd>
                <dt>Accrues until</dt>
                <dd>{formatTime(period.endTime)}</dd>
              </dl>
              {left === null && (
                <p className="muted">
                  {now > (period.approveBy ?? 0)
                    ? "Your team did not approve it in time, so nothing was paid."
                    : `Waiting for your team to approve it before ${formatTime(period.approveBy ?? 0)}.`}
                </p>
              )}
              {left?.length === 0 && <p className="muted">Nothing left to recover.</p>}
              {left?.map((item) => {
                const ready = now >= item.datum.recoveryTime;
                const key = keyOf(item);
                const [salary] = item.datum.vesting;
                return (
                  <div className="recover" key={key}>
                    <span>
                      {formatAmount(quantityIn(item.instance.output.amount, salary), salary)} left, recoverable from{" "}
                      {formatTime(item.datum.recoveryTime)}.
                      {isEmployer ? " Recover returns it to this wallet." : " Only the employer can recover it."}
                    </span>
                    <button
                      onClick={() => void recover(item)}
                      disabled={busy !== null || !ready || !isEmployer}
                    >
                      {busy?.key === key ? busy.step : "Recover"}
                    </button>
                  </div>
                );
              })}
            </article>
          );
        })}
      </div>
    </section>
  );
};
