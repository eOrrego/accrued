import { useCallback, useEffect, useMemo, useState } from "react";
import {
  accruedAmount,
  ADA,
  describeAsset,
  fixedAmount,
  formatAmount,
  Market,
  type MarketListing,
  Payroll,
  type PayrollProvider,
  quantityIn,
  type SettingsDeployment,
} from "accrued-off-chain";
import { scheduleOf } from "./accrued";
import { NETWORK, submitWithWallet, type Wallet, withReadRetry } from "./chain";
import { Reading, Receipt } from "./Feedback";
import { buyBlocked, buyCost, costText, minimumTopUp } from "./market";
import { formatTime, useNow } from "./shared";
import { Ruler, Slip } from "./Slip";

type Props = {
  wallet: Wallet;
  provider: PayrollProvider;
  payrolls: SettingsDeployment[];
  walletAddress: string;
  onPayslips: () => void;
};

type Offer = { market: Market; open: MarketListing };

const offerKey = ({ open }: Offer) => `${open.utxo.input.txHash}#${open.utxo.input.outputIndex}`;

/**
 * InvestorView lists the open listings of the markets of every known payroll,
 * with what is left in each payslip, when its period ends, the price and the
 * market fee. The connected wallet buys a listing, or withdraws its own. A
 * bought payslip shows up in the employee view, where it is claimed.
 */
export const InvestorView = ({ wallet, provider, payrolls, walletAddress, onPayslips }: Props) => {
  const now = useNow();
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ key: string; step: string } | null>(null);
  const [done, setDone] = useState<{ text: string; txHash: string } | null>(null);

  const markets = useMemo(
    () =>
      payrolls.map((deployment) => {
        const payroll = new Payroll({ provider, wallet: wallet.api, network: NETWORK, deployment });
        return new Market({ provider, wallet: wallet.api, network: NETWORK, payslipPolicy: payroll.policy, employerKeyHash: payroll.employerKeyHash });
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
            ? "Purchase confirmed. Claim the salary in Your payslips."
            : "Listing withdrawn. Check Your payslips once your wallet syncs.",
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

  const reading = offers === null && error === null;

  return (
    <section>
      <div className="section-head">
        <h2>Market</h2>
        <button className="link" onClick={() => void load()} disabled={reading || busy !== null}>
          Refresh
        </button>
      </div>
      <p className="muted">
        Buy what is left of a payslip today and claim it as it accrues. The employer cannot take the
        salary back before the payslip's recovery time.
      </p>
      {reading && <Reading>Reading the market…</Reading>}
      {error && <p className="error" role="alert">{error}</p>}
      {done && <Receipt hash={done.txHash}>{done.text}</Receipt>}
      {offers?.length === 0 && (
        <div className="empty">
          <h3>No payslip is for sale right now</h3>
          <p>
            To list a payslip, choose Sell the remainder in Your payslips. To check for new offers, choose Refresh.
          </p>
          <button onClick={onPayslips}>Go to Your payslips</button>
        </div>
      )}
      <div className="cards">
        {offers?.map((offer) => {
          const { open, market } = offer;
          const key = offerKey(offer);
          const { listing, instance } = open;
          const { priceAsset } = listing;
          const left = instance === null ? 0n : quantityIn(instance.utxo.output.amount, priceAsset);
          const accrued = instance === null ? 0n : accruedAmount(instance.datum, left, now);
          const schedule = instance && scheduleOf(instance.datum);
          const cost = buyCost(listing.price, priceAsset, market.protocol);
          const gain = left - cost.total;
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
                    <dd>{formatAmount(left, priceAsset)}</dd>
                    <dt>Accrued so far</dt>
                    <dd>{formatAmount(accrued, priceAsset)}</dd>
                    <dt>Period ends</dt>
                    <dd>{instance === null ? "unknown" : formatTime(instance.datum.endTime)}</dd>
                    <dt>Market fee</dt>
                    <dd>{formatAmount(cost.fee, priceAsset)}</dd>
                    <dt>{own ? "You get if sold" : "Seller gets"}</dt>
                    <dd>{formatAmount(cost.sellerGets, priceAsset)}</dd>
                    <dt>{own ? "Buyer pays" : "You pay"}</dt>
                    <dd>
                      <strong>{costText(cost, priceAsset)}</strong> plus the network fee
                    </dd>
                    {instance !== null && gain > 0n && (
                      <>
                        <dt>{own ? "Buyer earns" : "You earn"}</dt>
                        <dd>
                          <strong>{formatAmount(gain, priceAsset)}</strong> by claiming the rest
                          {now < instance.datum.endTime && ` until ${formatTime(instance.datum.endTime)}`}
                        </dd>
                      </>
                    )}
                    <dt>Open until</dt>
                    <dd>{formatTime(listing.deadline)}</dd>
                  </dl>
                  {own && <p className="hint">Withdraw to return the payslip to this wallet.</p>}
                  {!own && minimumTopUp(cost) > 0n && (
                    <p className="hint">
                      You pay {formatAmount(minimumTopUp(cost), ADA)} above the price, because Cardano asks for at least
                      1.5 ADA in the payment of the market fee.
                    </p>
                  )}
                  {blocked && <p className="hint">{blocked}</p>}
                  {own ? (
                    <button onClick={() => void run(offer, "withdraw")} disabled={busy !== null}>
                      {working ? busy.step : "Withdraw listing"}
                    </button>
                  ) : (
                    <button onClick={() => void run(offer, "buy")} disabled={busy !== null || blocked !== null}>
                      {working ? busy.step : `Buy for ${costText(cost, priceAsset)}`}
                    </button>
                  )}
                </>
              }
            >
              <p className="figure-label">Price</p>
              <p className="figure figure-fixed">
                {fixedAmount(listing.price, priceAsset)}
                <span className="figure-unit">{describeAsset(priceAsset).ticker}</span>
              </p>
              {schedule && <Ruler schedule={schedule} now={now} />}
            </Slip>
          );
        })}
      </div>
    </section>
  );
};
