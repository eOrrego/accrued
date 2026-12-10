import { useCallback, useEffect, useMemo, useState } from "react";
import { Market, Payroll, type Payslip, type PayrollProvider, type SettingsDeployment } from "accrued-off-chain";
import { accruedLovelace, formatAda, lovelaceOf } from "./accrued";
import { NETWORK, submitWithWallet, type Wallet, withReadRetry } from "./chain";
import { latestDeadline, LISTING_OPTIONS, readListing } from "./market";
import { encodePayrollId } from "./payrolls";
import { explorer, formatTime, useNow } from "./shared";

type Props = { wallet: Wallet; provider: PayrollProvider; payrolls: SettingsDeployment[] };

type Row = { payroll: Payroll; payrollId: string; slip: Payslip };

/**
 * EmployeeView lists the payslips that the connected wallet holds in every
 * known payroll, shows what each one has accrued second by second from the
 * local clock, and claims it with the payslip. It also lists a payslip for
 * sale in the market of its payroll, with what is left in it.
 */
export const EmployeeView = ({ wallet, provider, payrolls }: Props) => {
  const now = useNow();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ unit: string; step: string } | null>(null);
  const [lastClaim, setLastClaim] = useState<string | null>(null);
  const [lastListing, setLastListing] = useState<string | null>(null);
  const [selling, setSelling] = useState<string | null>(null);
  const [priceText, setPriceText] = useState("");
  const [openForMs, setOpenForMs] = useState<number>(LISTING_OPTIONS[0].ms);

  const instances = useMemo(
    () =>
      payrolls.map((deployment) => ({
        payrollId: encodePayrollId(deployment),
        payroll: new Payroll({ provider, wallet: wallet.api, network: NETWORK, deployment }),
      })),
    [payrolls, provider, wallet],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const found = await Promise.all(
        instances.map(async ({ payroll, payrollId }) =>
          (await withReadRetry(() => payroll.payslips())).map((slip) => ({ payroll, payrollId, slip })),
        ),
      );
      setRows(found.flat().sort((a, b) => a.slip.datum.startTime - b.slip.datum.startTime));
    } catch (cause) {
      setError(`the payslips cannot be read because ${(cause as Error).message}`);
    }
  }, [instances]);

  useEffect(() => {
    void load();
  }, [load]);

  const claim = async ({ payroll, slip }: Row) => {
    setError(null);
    setLastClaim(null);
    setBusy({ unit: slip.unit, step: "Building the claim" });
    try {
      const built = await payroll.claim(slip);
      const txHash = await submitWithWallet(built, wallet, provider, (step) =>
        setBusy({ unit: slip.unit, step }),
      );
      setLastClaim(txHash);
      await load();
    } catch (cause) {
      setError(`the salary cannot be claimed because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const sell = async ({ payroll, slip }: Row) => {
    setError(null);
    setLastListing(null);
    setBusy({ unit: slip.unit, step: "Building the listing" });
    try {
      const { price, deadline } = readListing({
        priceText,
        openForMs,
        remaining: lovelaceOf(slip.instance.output.amount),
        datum: slip.datum,
        now: Date.now(),
      });
      const market = new Market({
        provider,
        wallet: wallet.api,
        network: NETWORK,
        payslipPolicy: payroll.policy,
      });
      const built = await market.list(slip.unit, price, deadline);
      const txHash = await submitWithWallet(built, wallet, provider, (step) =>
        setBusy({ unit: slip.unit, step }),
      );
      setLastListing(txHash);
      setSelling(null);
      setPriceText("");
      await load();
    } catch (cause) {
      setError(`the payslip cannot be listed because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  if (rows === null && error === null) return <p className="muted">Reading your payslips…</p>;

  return (
    <section>
      <div className="section-head">
        <h2>Your payslips</h2>
        <button className="link" onClick={() => void load()} disabled={busy !== null}>
          Refresh
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {lastClaim && (
        <p className="success">
          Claimed.{" "}
          <a href={`${explorer}/transaction/${lastClaim}`} target="_blank" rel="noreferrer">
            See the transaction
          </a>
        </p>
      )}
      {lastListing && (
        <p className="success">
          Listed for sale. Buyers find it in the Market tab.{" "}
          <a href={`${explorer}/transaction/${lastListing}`} target="_blank" rel="noreferrer">
            See the transaction
          </a>
        </p>
      )}
      {rows?.length === 0 && (
        <p className="muted">
          This wallet holds no payslip of the payrolls this browser knows. Share your address with
          your employer to get paid.
        </p>
      )}
      <div className="cards">
        {rows?.map((row) => {
          const { slip } = row;
          const salary = slip.datum.vesting.find((a) => a.policyId === "" && a.assetName === "");
          const total = salary?.total ?? 0n;
          const inInstance = lovelaceOf(slip.instance.output.amount);
          const claimable = accruedLovelace(slip.datum, inInstance, now);
          const claimed = total > inInstance ? total - inInstance : 0n;
          const span = slip.datum.endTime - slip.datum.startTime;
          const progress = Math.min(1, Math.max(0, (now - slip.datum.startTime) / span));
          const working = busy?.unit === slip.unit;
          return (
            <article className="card" key={slip.unit}>
              <header>
                <span className="label">Payslip</span>
                <code title={slip.unit}>{slip.unit.slice(56, 72)}…</code>
              </header>
              <p className="accrued">
                {formatAda(claimable)} <span>ADA to claim</span>
              </p>
              <div className="bar">
                <div style={{ width: `${progress * 100}%` }} />
              </div>
              <dl>
                <dt>Salary</dt>
                <dd>{formatAda(total)} ADA</dd>
                <dt>Claimed</dt>
                <dd>{formatAda(claimed)} ADA</dd>
                <dt>Accrues from</dt>
                <dd>{formatTime(slip.datum.startTime)}</dd>
                <dt>Until</dt>
                <dd>{formatTime(slip.datum.endTime)}</dd>
              </dl>
              <button onClick={() => void claim(row)} disabled={busy !== null || claimable === 0n}>
                {working && selling !== slip.unit ? busy.step : "Claim"}
              </button>
              {selling === slip.unit ? (
                <div className="sell">
                  <label className="field">
                    <span className="label">Price in ADA, for the {formatAda(inInstance)} ADA left</span>
                    <input
                      className="amount"
                      inputMode="decimal"
                      placeholder="ADA"
                      value={priceText}
                      onChange={(event) => setPriceText(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="label">Open for</span>
                    <select value={openForMs} onChange={(event) => setOpenForMs(Number(event.target.value))}>
                      {LISTING_OPTIONS.map((option) => (
                        <option key={option.ms} value={option.ms}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="actions">
                    <button onClick={() => void sell(row)} disabled={busy !== null}>
                      {working ? busy.step : "List for sale"}
                    </button>
                    <button className="link" onClick={() => setSelling(null)} disabled={busy !== null}>
                      Cancel
                    </button>
                  </p>
                </div>
              ) : (
                latestDeadline(slip.datum) > now && (
                  <button
                    className="link"
                    onClick={() => {
                      setSelling(slip.unit);
                      setPriceText("");
                    }}
                    disabled={busy !== null || inInstance === 0n}
                  >
                    Sell the remainder
                  </button>
                )
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
