import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Market,
  type MarketListing,
  Payroll,
  type PayrollProvider,
  type SettingsDeployment,
} from "accrued-off-chain";
import { accruedLovelace, formatAda, lovelaceOf } from "./accrued";
import { NETWORK, submitWithWallet, type Wallet, withReadRetry } from "./chain";
import { buyBlocked, buyCost } from "./market";
import { explorer, formatTime, useNow } from "./shared";
import { Slip } from "./Slip";

type Props = {
  wallet: Wallet;
  provider: PayrollProvider;
  payrolls: SettingsDeployment[];
  walletAddress: string;
};

type Offer = { market: Market; open: MarketListing };

const offerKey = ({ open }: Offer) => `${open.utxo.input.txHash}#${open.utxo.input.outputIndex}`;

/**
 * InvestorView lists the open listings of the markets of every known payroll,
 * with what is left in each payslip, when its period ends, the price and the
 * market fee. The connected wallet buys a listing, or withdraws its own. A
 * bought payslip shows up in the employee view, where it is claimed.
 */
export const InvestorView = ({ wallet, provider, payrolls, walletAddress }: Props) => {
  const now = useNow();
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ key: string; step: string } | null>(null);
  const [done, setDone] = useState<{ text: string; txHash: string } | null>(null);

  const markets = useMemo(
    () =>
      payrolls.map((deployment) => {
        const payroll = new Payroll({ provider, wallet: wallet.api, network: NETWORK, deployment });
        return new Market({ provider, wallet: wallet.api, network: NETWORK, payslipPolicy: payroll.policy });
      }),
    [payrolls, provider, wallet],
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const found = await Promise.all(
        markets.map(async (market) =>
          (await withReadRetry(() => market.listings())).map((open) => ({ market, open })),
        ),
      );
      setOffers(found.flat().sort((a, b) => a.open.listing.deadline - b.open.listing.deadline));
    } catch (cause) {
      setError(`the market cannot be read because ${(cause as Error).message}`);
    }
  }, [markets]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (offer: Offer, action: "buy" | "withdraw") => {
    const key = offerKey(offer);
    setError(null);
    setDone(null);
    setBusy({ key, step: action === "buy" ? "Building the buy" : "Building the withdrawal" });
    try {
      const built =
        action === "buy" ? await offer.market.buy(offer.open) : await offer.market.withdraw(offer.open);
      const txHash = await submitWithWallet(built, wallet, provider, (step) => setBusy({ key, step }));
      setDone({
        text:
          action === "buy"
            ? "Bought. The payslip is in Your payslips, where you claim it."
            : "Withdrawn. The payslip is back in Your payslips.",
        txHash,
      });
      await load();
    } catch (cause) {
      const what = action === "buy" ? "bought" : "withdrawn";
      setError(`the listing cannot be ${what} because ${(cause as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  if (offers === null && error === null) return <p className="muted">Reading the market…</p>;

  return (
    <section>
      <div className="section-head">
        <h2>Market</h2>
        <button className="link" onClick={() => void load()} disabled={busy !== null}>
          Refresh
        </button>
      </div>
      <p className="muted">
        Buy what is left of a payslip today and claim it as it accrues. The employer cannot take the
        salary back before the payslip's recovery time.
      </p>
      {error && <p className="error">{error}</p>}
      {done && (
        <p className="success">
          {done.text}{" "}
          <a href={`${explorer}/transaction/${done.txHash}`} target="_blank" rel="noreferrer">
            See the transaction
          </a>
        </p>
      )}
      {offers?.length === 0 && (
        <div className="empty">
          <h3>No payslip is for sale right now</h3>
          <p>
            A holder lists one from Your payslips with Sell the remainder, and it shows up here for
            every wallet.
          </p>
        </div>
      )}
      <div className="cards">
        {offers?.map((offer) => {
          const { open, market } = offer;
          const key = offerKey(offer);
          const { listing, instance } = open;
          const left = instance === null ? 0n : lovelaceOf(instance.utxo.output.amount);
          const accrued = instance === null ? 0n : accruedLovelace(instance.datum, left, now);
          const cost = buyCost(listing.price, market.protocol);
          const own = listing.seller === walletAddress;
          const blocked = own ? null : buyBlocked(open, now, market.protocol);
          const working = busy?.key === key;
          return (
            <Slip
              key={key}
              title={
                <>
                  Payslip <code title={open.unit}>{open.unit.slice(56, 68)}</code>
                </>
              }
              status={{ text: own ? "Your listing" : "For sale", tone: "idle" }}
              stub={
                <>
                  <dl>
                    <dt>Left in the payslip</dt>
                    <dd>{formatAda(left)} ADA</dd>
                    <dt>Accrued so far</dt>
                    <dd>{formatAda(accrued)} ADA</dd>
                    <dt>Period ends</dt>
                    <dd>{instance === null ? "unknown" : formatTime(instance.datum.endTime)}</dd>
                    <dt>Market fee</dt>
                    <dd>{formatAda(cost.fee)} ADA</dd>
                    {cost.toTreasury > cost.fee && (
                      <>
                        <dt>Sent to the treasury</dt>
                        <dd>{formatAda(cost.toTreasury)} ADA, the lowest an output holds</dd>
                      </>
                    )}
                    <dt>Seller gets</dt>
                    <dd>{formatAda(cost.sellerGets)} ADA</dd>
                    <dt>You pay</dt>
                    <dd>{formatAda(cost.total)} ADA plus the network fee</dd>
                    <dt>Open until</dt>
                    <dd>{formatTime(listing.deadline)}</dd>
                  </dl>
                  {blocked && <p className="muted">{blocked}</p>}
                  {own ? (
                    <button onClick={() => void run(offer, "withdraw")} disabled={busy !== null}>
                      {working ? busy.step : "Withdraw listing"}
                    </button>
                  ) : (
                    <button onClick={() => void run(offer, "buy")} disabled={busy !== null || blocked !== null}>
                      {working ? busy.step : `Buy for ${formatAda(cost.total)} ADA`}
                    </button>
                  )}
                </>
              }
            >
              <p className="figure-label">Price</p>
              <p className="figure figure-fixed">
                {formatAda(listing.price)}
                <span className="figure-unit">ADA</span>
              </p>
            </Slip>
          );
        })}
      </div>
    </section>
  );
};
