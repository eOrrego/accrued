import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  accruedAmount,
  describeAsset,
  fixedAmount,
  formatAmount,
  isAda,
  Market,
  MIN_OUTPUT_LOVELACE,
  Payroll,
  type Payslip,
  type PayrollProvider,
  quantityIn,
  type SettingsDeployment,
} from "accrued-off-chain";
import { claimableAt, missesOther, scheduleOf } from "./accrued";
import { NETWORK, submitWithWallet, type Wallet, withReadRetry } from "./chain";
import { preview, Reading, Receipt } from "./Feedback";
import { buyCost, latestDeadline, LISTING_OPTIONS, readListing, sellBlocked } from "./market";
import { Meter } from "./Meter";
import { encodePayrollId } from "./payrolls";
import { formatTime, useNow } from "./shared";
import { Ruler, Slip, statusOf } from "./Slip";

type Props = {
  wallet: Wallet;
  provider: PayrollProvider;
  payrolls: SettingsDeployment[];
  /** Takes a wallet without payslips to where it pays itself a period. */
  onStart: () => void;
};

type Row = { payroll: Payroll; payrollId: string; slip: Payslip };

/**
 * EmployeeView lists the payslips that the connected wallet holds in every
 * known payroll, shows what each one has accrued second by second from the
 * local clock, and claims it with the payslip. It also lists a payslip for
 * sale in the market of its payroll, with what is left in it. A wallet without
 * payslips gets the steps to pay itself a period.
 */
export const EmployeeView = ({ wallet, provider, payrolls, onStart }: Props) => {
  const now = useNow();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ unit: string; step: string } | null>(null);
  const [receipt, setReceipt] = useState<{ hash: string; text: string } | null>(null);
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

  const latestLoad = useRef(0);

  /**
   * load reads the payslips of the wallet and shows them. Only the read that
   * started last is shown. With `claimed`, the unit of a payslip whose claim
   * the chain just confirmed, the read is quiet: it reports no error, and it
   * is shown only if it has every other payslip on screen, since the wallet
   * can still be behind the chain.
   */
  const load = useCallback(
    async (claimed?: string) => {
      const quiet = claimed !== undefined;
      const read = ++latestLoad.current;
      if (!quiet) setError(null);
      try {
        const found = await Promise.all(
          instances.map(async ({ payroll, payrollId }) =>
            (await withReadRetry(() => payroll.payslips())).map((slip) => ({ payroll, payrollId, slip })),
          ),
        );
        if (read !== latestLoad.current) return;
        const next = found.flat().sort((a, b) => a.slip.datum.startTime - b.slip.datum.startTime);
        const units = next.map(({ slip }) => slip.unit);
        setRows((shown) =>
          claimed !== undefined && missesOther((shown ?? []).map(({ slip }) => slip.unit), units, claimed)
            ? shown
            : next,
        );
      } catch (cause) {
        if (quiet || read !== latestLoad.current) return;
        setError(`the payslips cannot be read because ${(cause as Error).message}`);
      }
    },
    [instances],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const claim = async ({ payroll, slip }: Row) => {
    setError(null);
    setReceipt(null);
    if (selling === slip.unit) setSelling(null);
    setBusy({ unit: slip.unit, step: "Building the claim" });
    try {
      const built = await payroll.claim(slip);
      const txHash = await submitWithWallet(
        built,
        wallet,
        provider,
        (step) => setBusy({ unit: slip.unit, step }),
        undefined,
        (confirmed) => {
          setReceipt({ hash: confirmed, text: "Claim confirmed." });
          void load(slip.unit);
        },
      );
      setReceipt({ hash: txHash, text: "Claim confirmed." });
      await load();
    } catch (cause) {
      setError(`the salary cannot be claimed because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const sell = async ({ payroll, slip }: Row) => {
    setError(null);
    setReceipt(null);
    setBusy({ unit: slip.unit, step: "Building the listing" });
    try {
      const { price, priceAsset, deadline } = readListing({
        priceText,
        openForMs,
        remaining: quantityIn(slip.instance.output.amount, slip.datum.vesting[0]),
        datum: slip.datum,
        now: Date.now(),
      });
      const market = new Market({
        provider,
        wallet: wallet.api,
        network: NETWORK,
        payslipPolicy: payroll.policy,
        employerKeyHash: payroll.employerKeyHash,
      });
      const built = await market.list(slip.unit, price, priceAsset, deadline);
      const txHash = await submitWithWallet(built, wallet, provider, (step) =>
        setBusy({ unit: slip.unit, step }),
      );
      setReceipt({ hash: txHash, text: "Listed for sale. Manage your listing in Market." });
      setSelling(null);
      setPriceText("");
      await load();
    } catch (cause) {
      setError(`the payslip cannot be listed because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const reading = rows === null && error === null;

  return (
    <section>
      <div className="section-head">
        <h2>Your payslips</h2>
        <button className="link" onClick={() => void load()} disabled={reading || busy !== null}>
          Refresh
        </button>
      </div>
      {reading && <Reading>Reading your payslips…</Reading>}
      {error && <p className="error" role="alert">{error}</p>}
      {receipt && <Receipt hash={receipt.hash}>{receipt.text}</Receipt>}
      {rows?.length === 0 && (
        <div className="empty">
          <h3>No payslips in this wallet</h3>
          <p>Just got paid? {wallet.name} can take a few minutes to sync. Then choose Refresh.</p>
          <p>
            A payslip arrives when an employer pays a period to your address. To watch one accrue
            right now, pay yourself a test salary:
          </p>
          <ol>
            <li>Create your payroll under Your payrolls.</li>
            <li>Pay a period to your own address.</li>
            <li>Come back here to watch it accrue and claim it.</li>
          </ol>
          <button onClick={onStart}>Go to your payrolls</button>
        </div>
      )}
      <div className="cards">
        {rows?.map((row) => {
          const { slip } = row;
          const { startTime, endTime } = slip.datum;
          const schedule = scheduleOf(slip.datum);
          if (schedule === null) return null;
          const { asset, total } = schedule;
          const { ticker, decimals } = describeAsset(asset);
          const inInstance = quantityIn(slip.instance.output.amount, asset);
          const claimable = accruedAmount(slip.datum, inInstance, now);
          const claimed = total > inInstance ? total - inInstance : 0n;
          const accruing = now >= startTime && now < endTime;
          const working = busy?.unit === slip.unit;
          const limit = latestDeadline(slip.datum);
          const listing = selling === slip.unit && priceText.trim()
            ? preview(() => readListing({ priceText, openForMs, remaining: inInstance, datum: slip.datum, now }))
            : null;
          const proceeds = listing?.value && buyCost(listing.value.price, asset);
          const unsellable = sellBlocked(slip.datum, now);
          return (
            <Slip
              key={slip.unit}
              title={
                <>
                  Payslip <code title={slip.unit}>{slip.unit.slice(56, 68)}</code>
                </>
              }
              status={statusOf(schedule, now)}
              stub={
                <>
                  <dl>
                    <dt>Salary</dt>
                    <dd>{formatAmount(total, asset)}</dd>
                    <dt>Claimed</dt>
                    <dd>{formatAmount(claimed, asset)}</dd>
                    <dt>Accrues from</dt>
                    <dd>{formatTime(startTime)}</dd>
                    <dt>Until</dt>
                    <dd>{formatTime(endTime)}</dd>
                  </dl>
                  <p className="hint">
                    {claimable > 0n
                      ? `Claim sends the accrued ${ticker} to this wallet. Network fees apply.`
                      : now < startTime
                        ? "You can claim once the salary starts accruing."
                        : accruing && inInstance > 0n
                          ? isAda(asset) && inInstance <= MIN_OUTPUT_LOVELACE
                            ? `The last ${formatAmount(inInstance, asset)} can be claimed when the period ends.`
                            : "Wait for more salary to accrue before claiming again."
                          : "No salary left to claim."}
                  </p>
                  <button onClick={() => void claim(row)} disabled={busy !== null || claimable === 0n}>
                    {working && selling !== slip.unit ? busy.step : "Claim"}
                  </button>
                  {selling === slip.unit ? (
                    <div className="sell">
                      <label className="field">
                        <span className="label">Price in {ticker}, for the {formatAmount(inInstance, asset)} left</span>
                        <input
                          className="amount"
                          inputMode="decimal"
                          placeholder={ticker}
                          autoFocus
                          disabled={busy !== null}
                          aria-invalid={!!listing?.error}
                          aria-describedby="sale-summary"
                          value={priceText}
                          onChange={(event) => setPriceText(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="label">Open for</span>
                        <select
                          disabled={busy !== null}
                          value={openForMs}
                          onChange={(event) => setOpenForMs(Number(event.target.value))}
                        >
                          {LISTING_OPTIONS.map((option) => (
                            <option key={option.ms} value={option.ms}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p
                        id="sale-summary"
                        className={listing?.error || limit <= now ? "error" : "summary"}
                        aria-live="polite"
                      >
                        {limit <= now ? (
                          "There is no time left for a buyer."
                        ) : listing?.error ? (
                          `Enter more than 0 and at most ${formatAmount(inInstance, asset)}. Use up to ${decimals} decimal places.`
                        ) : proceeds ? (
                          <>
                            If sold, you get <strong>{formatAmount(proceeds.sellerGets, asset)}</strong> after
                            the {formatAmount(proceeds.fee, asset)} market fee. The buyer gets the remaining salary.
                            {now + openForMs > limit && ` This listing closes early at ${formatTime(limit)}.`}
                          </>
                        ) : (
                          "Enter a price to see what you would receive after the market fee."
                        )}
                      </p>
                      <p className="actions">
                        <button onClick={() => void sell(row)} disabled={busy !== null || !listing?.value}>
                          {working ? busy.step : "List for sale"}
                        </button>
                        <button className="link" onClick={() => setSelling(null)} disabled={busy !== null}>
                          Cancel
                        </button>
                      </p>
                    </div>
                  ) : (
                    unsellable !== null ? (
                      inInstance > 0n && now < slip.datum.recoveryTime && <p className="hint">{unsellable}</p>
                    ) : (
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
                </>
              }
            >
              <p className="figure-label">To claim</p>
              <p className="figure">
                <Meter
                  rollIn
                  valueAt={(ms) => claimableAt(schedule, inInstance, ms)}
                  asset={asset}
                  perSecond={accruing ? (Number(total) * 1000) / (endTime - startTime) : 0}
                  max={Number(total)}
                />
                <span className="sr-only">{fixedAmount(claimable, asset)}</span>
                <span className="figure-unit">{ticker}</span>
              </p>
              <Ruler schedule={schedule} now={now} />
            </Slip>
          );
        })}
      </div>
    </section>
  );
};
