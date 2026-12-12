import { useCallback, useEffect, useMemo, useState } from "react";
import { serializeRewardAddress } from "@meshsdk/core";
import {
  Payroll,
  type PayrollParams,
  type PayrollProvider,
  type Recoverable,
  type SettingsDeployment,
  type SettingsState,
} from "accrued-off-chain";
import { formatAda, lovelaceOf } from "./accrued";
import { NETWORK, submitWithWallet, type Wallet, withReadRetry } from "./chain";
import { adaText, type EmployeeRow, PERIOD_OPTIONS, payBlocked, readEmployees } from "./employer";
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

type PeriodRow = { period: PaidPeriod; left: Recoverable[] };

const BLANK_ROW: EmployeeRow = { address: "", ada: "" };

const describeParams = ({ paused, maxPerPayslip, minClaimWindow }: PayrollParams) =>
  `${paused ? "paused" : "running"}, at most ${adaText(maxPerPayslip)} ADA per payslip, ` +
  `${minClaimWindow / 60_000} min to claim after a period ends`;

const keyOf = ({ instance }: Recoverable) => `${instance.input.txHash}#${instance.input.outputIndex}`;

/**
 * EmployerView shows one payroll: its parameters with any pending change,
 * whether its payslip credential is registered, and the link to share with
 * employees. The employer pays a period from it to one or more employees and
 * recovers what each period left unclaimed once its recovery time passes.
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
  const isEmployer = deployment.authKeyHash === walletKeyHash;
  const shareLink = `${window.location.origin}${window.location.pathname}?payroll=${payrollId}`;
  const payroll = useMemo(
    () => new Payroll({ provider, wallet: wallet.api, network: NETWORK, deployment }),
    [provider, wallet, deployment],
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
          stored.map(async (period) => ({
            period,
            left: await withReadRetry(() => payroll.recoverable(period.txHash)),
          })),
        ),
      );
    } catch (cause) {
      setError(`the payroll cannot be read because ${(cause as Error).message}`);
    }
  }, [payroll, payrollId, provider]);

  useEffect(() => {
    void load();
  }, [load]);

  const setRow = (index: number, change: Partial<EmployeeRow>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const pay = async () => {
    if (status === null) return;
    setError(null);
    setDone(null);
    let employees;
    try {
      employees = readEmployees(rows, status.state.params.maxPerPayslip, NETWORK);
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }
    setBusy({ key: "pay", step: "Building the payment" });
    try {
      const { built, slips } = await payroll.pay(employees, { periodMs });
      const txHash = await submitWithWallet(
        built,
        wallet,
        provider,
        (step) => setBusy({ key: "pay", step }),
        (submitted) =>
          rememberPeriod(window.localStorage, {
            payrollId,
            txHash: submitted,
            paidAt: Date.now(),
            endTime: slips[0]?.datum.endTime ?? Date.now() + periodMs,
            employees: employees.map(({ address, lovelace }) => ({
              address,
              lovelace: lovelace.toString(),
            })),
          }),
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

  const recover = async (item: Recoverable) => {
    setError(null);
    setDone(null);
    setBusy({ key: keyOf(item), step: "Building the recovery" });
    try {
      const built = await payroll.recover(item);
      const txHash = await submitWithWallet(built, wallet, provider, (step) =>
        setBusy({ key: keyOf(item), step }),
      );
      setDone({ label: "Recovered", txHash });
      await load();
    } catch (cause) {
      setError(`the salary cannot be recovered because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const blocked = status === null ? null : payBlocked(status.state, isEmployer);

  const payment = useMemo(() => {
    if (!status || blocked || rows.every(({ address, ada }) => !address.trim() && !ada.trim())) return null;
    return preview(() => readEmployees(rows, status.state.params.maxPerPayslip, NETWORK));
  }, [status, blocked, rows]);
  const invalid = payment?.error?.match(/field "(address|amount)" of employee (\d+)/);
  const invalidRow = Number(invalid?.[2]) - 1;
  const duration = PERIOD_OPTIONS.find(({ ms }) => ms === periodMs)?.label;

  return (
    <section>
      <div className="section-head">
        <h2>Payroll</h2>
        <span>
          <button className="link" onClick={() => void load()} disabled={busy !== null}>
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
            <dd>{isEmployer ? "this wallet" : <code>{deployment.authKeyHash.slice(0, 16)}…</code>}</dd>
          </dl>
        )}
        <div className="field">
          <label className="label" htmlFor="share-link">Link for employees</label>
          <div className="copy">
            <input id="share-link" readOnly value={shareLink} onFocus={(event) => event.target.select()} />
            <CopyButton value={shareLink} label="Copy link for employees">Copy</CopyButton>
          </div>
        </div>
      </article>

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
              <span className="label">Salary in ADA<span className="sr-only"> for employee {i + 1}</span></span>
              <input
                className="amount"
                placeholder="ADA"
                inputMode="decimal"
                value={row.ada}
                disabled={busy !== null}
                aria-invalid={invalid?.[1] === "amount" && invalidRow === i}
                aria-describedby={invalidRow === i ? "payment-summary" : undefined}
                onChange={(event) => setRow(i, { ada: event.target.value })}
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
                  : [...current, { address: walletAddress, ada: "" }],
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
              Lock <strong>{adaText(payment.value.reduce((sum, entry) => sum + entry.lovelace, 0n))} ADA</strong> across{" "}
              {payment.value.length} {payment.value.length === 1 ? "payslip" : "payslips"} for {duration}.
              Accrual starts one minute after payment. Network fees apply.
            </>
          ) : !payment ? (
            "Add an address and a salary to pay. Accrual starts one minute after payment."
          ) : invalid?.[1] === "address" ? (
            `Enter a ${NETWORK} address for employee ${invalid[2]}.`
          ) : invalid?.[1] === "amount" ? (
            `Enter more than 0 and at most ${adaText(status.state.params.maxPerPayslip)} ADA for employee ${invalid[2]}. Use up to 6 decimal places.`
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
          const total = period.employees.reduce((sum, e) => sum + BigInt(e.lovelace), 0n);
          return (
            <article className="card" key={period.txHash}>
              <header>
                <span className="label">Period</span>
                <Transaction hash={period.txHash} compact />
              </header>
              <dl>
                <dt>Paid</dt>
                <dd>
                  {formatAda(total)} ADA to {period.employees.length}{" "}
                  {period.employees.length === 1 ? "employee" : "employees"}
                </dd>
                <dt>Accrues until</dt>
                <dd>{formatTime(period.endTime)}</dd>
              </dl>
              {left.length === 0 && <p className="muted">Nothing left to recover.</p>}
              {left.map((item) => {
                const ready = now >= item.datum.recoveryTime;
                const key = keyOf(item);
                return (
                  <div className="recover" key={key}>
                    <span>
                      {formatAda(lovelaceOf(item.instance.output.amount))} ADA left, recoverable from{" "}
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
