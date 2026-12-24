import { type BuiltTx, type PlutusScript, TxBuilder } from "@meshsdk/core";

import {
  buyParts,
  findInstance,
  type ListedInstance,
  listingAddress,
  listings,
  listingScript,
  listParts,
  type OpenListing,
  withdrawListingParts,
} from "./listing.js";
import type { Employer } from "./employer.js";
import type { PayAsset } from "./pay-asset.js";
import { type ListingProtocol, PROTOCOL } from "./protocol.js";
import { chainTime, readTime, type SettingsInput } from "./settings.js";

// The payslip market of one payroll, seen from one wallet. It reads the open
// listings with the instance each payslip collects, and builds the listing,
// the buy and the withdrawal for the wallet to sign.

/** An open listing with the instance its payslip collects, or null when none is found. */
export type MarketListing = OpenListing & { instance: ListedInstance | null };

/**
 * The market of the payroll whose payslips have the policy `payslipPolicy` and
 * whose employer has the payment key `employer`.
 */
export class Market {
  readonly script: PlutusScript;
  readonly address: string;
  readonly protocol: ListingProtocol;
  private readonly input: Pick<SettingsInput, "provider" | "wallet" | "network"> & {
    payslipPolicy: string;
    employer: Employer;
  };
  private readonly builder: TxBuilder;

  constructor(
    input: Pick<SettingsInput, "provider" | "wallet" | "network"> & {
      payslipPolicy: string;
      employer: Employer;
      protocol?: ListingProtocol;
    },
  ) {
    this.input = input;
    this.protocol = input.protocol ?? PROTOCOL;
    this.script = listingScript(input.payslipPolicy, this.protocol);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.address = listingAddress(this.builder, this.script);
  }

  /** listings returns the open listings of the market, each with the instance its payslip collects. */
  async listings(): Promise<MarketListing[]> {
    const fetch = (address: string) => this.input.provider.fetchAddressUTxOs(address);
    const { payslipPolicy, employer } = this.input;
    const open = await listings(this.builder, this.script, payslipPolicy, fetch);
    const now = await readTime(this.input.provider);
    return Promise.all(
      open.map(async (listing) => ({
        ...listing,
        instance: await findInstance(this.builder, payslipPolicy, employer, listing, now, fetch),
      })),
    );
  }

  /**
   * list builds the listing of the payslip `unit` at `price` of `priceAsset`,
   * fee included, open until `deadline`. `priceAsset` is the asset the payslip
   * collects, or nobody can buy the listing. The wallet provides the payslip,
   * and its change address is the seller that the buy pays.
   */
  async list(
    unit: string,
    price: bigint,
    priceAsset: PayAsset,
    deadline: number,
  ): Promise<BuiltTx> {
    const { changeAddress } = await this.builder.readPayer(this.input.wallet);
    const parts = listParts({
      txBuilder: this.builder,
      script: this.script,
      unit,
      payslipPolicy: this.input.payslipPolicy,
      seller: changeAddress,
      price,
      priceAsset,
      deadline,
    });
    return this.builder.build(parts, { payer: this.input.wallet });
  }

  /**
   * buy builds the buy of `open` by the wallet, valid from the chain's time.
   * The wallet pays the seller and the treasury and gets the payslip.
   *
   * It throws when the instance of the payslip is not found, and for the
   * cases where `buyParts` throws.
   */
  async buy(open: MarketListing): Promise<BuiltTx> {
    if (open.instance === null) {
      throw new Error("the payslip cannot be bought because the instance it collects is not found");
    }
    const now = await chainTime(this.input.provider);
    const parts = buyParts({
      script: this.script,
      open,
      instance: open.instance,
      now,
      protocol: this.protocol,
    });
    return this.builder.build(parts, { payer: this.input.wallet });
  }

  /** withdraw builds the withdrawal of `open`, which gives the payslip back to the seller's wallet. */
  async withdraw(open: OpenListing): Promise<BuiltTx> {
    return this.builder.build(withdrawListingParts({ script: this.script, open }), {
      payer: this.input.wallet,
    });
  }
}
