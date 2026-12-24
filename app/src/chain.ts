import {
  BlockfrostProvider,
  type BuiltTx,
  type Cip30WalletApi,
  serializeRewardAddress,
  toMeshUtxo,
  TxBuilder,
} from "@meshsdk/core";
import {
  employerCredential,
  KoiosProvider,
  type PayrollProvider,
  type Team,
  waitForTx,
  withRetry,
} from "accrued-off-chain";
import { steadyReads } from "./answered";
import { publishTx } from "./txProgress";

declare const __NETWORK__: "preview" | "preprod" | "mainnet";
declare const __PROVIDER_PATH__: string;
declare const __PROVIDER_KIND__: "koios" | "demeter";

/** The network the app works on, from CARDANO_NETWORK in the root .env. */
export const NETWORK = __NETWORK__;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * createProvider returns the provider that reads the chain and submits, through
 * the proxy of the dev server or of the hosting, which holds the keys. It is
 * Demeter on the dev server when app/.env has DEMETER_API_KEY, and Koios
 * otherwise, which includes every production build.
 */
export const createProvider = (): PayrollProvider => {
  const url = `${window.location.origin}${__PROVIDER_PATH__}`;
  return __PROVIDER_KIND__ === "demeter"
    ? withRetry(new BlockfrostProvider(url))
    : new KoiosProvider(url);
};

/**
 * isRegistered reports whether the credential of `team` is registered, so its
 * approvals can withdraw. A provider fails for an account it never saw, which
 * is one that is not registered.
 */
export const isRegistered = async (provider: PayrollProvider, team: Team): Promise<boolean> => {
  const { hash } = employerCredential(team);
  const account = serializeRewardAddress(hash, true, NETWORK === "mainnet" ? 1 : 0);
  return provider.fetchAccountInfo(account).then(
    ({ active }) => active,
    () => false,
  );
};

/** A wallet connected through CIP-30, with the name the app shows. */
export type Wallet = { name: string; api: Cip30WalletApi };

type Cip30Entry = { name?: string; enable(): Promise<Cip30WalletApi> };

const displayName = (key: string, entry: Cip30Entry) => {
  const name = entry.name ?? key;
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** installedWallets lists the CIP-30 wallets of this browser by their key in window.cardano. */
export const installedWallets = (): { key: string; name: string }[] => {
  const cardano = (window as { cardano?: Record<string, Cip30Entry> }).cardano ?? {};
  return Object.entries(cardano)
    .filter(([, entry]) => typeof entry?.enable === "function")
    .map(([key, entry]) => ({ key, name: displayName(key, entry) }));
};

/** connectWallet asks the wallet `key` of window.cardano for access. */
export const connectWallet = async (key: string): Promise<Wallet> => {
  const entry = (window as { cardano?: Record<string, Cip30Entry> }).cardano?.[key];
  if (entry === undefined) {
    throw new Error(`the wallet cannot be connected because ${key} is not installed in this browser`);
  }
  return { name: displayName(key, entry), api: steadyReads(await entry.enable()) };
};

/** walletAddress returns the change address of the wallet in bech32. */
export const walletAddress = async (wallet: Wallet, provider: PayrollProvider): Promise<string> =>
  (await new TxBuilder({ network: NETWORK, provider }).readPayer(wallet.api)).changeAddress;

/**
 * walletOnNetwork checks that the wallet works on the app's network: the
 * provider has to find one of the UTxOs the wallet lists. CIP-30 reports the
 * same network id for preview and preprod, so the id alone cannot tell them
 * apart.
 */
export const walletOnNetwork = async (wallet: Wallet, provider: PayrollProvider): Promise<void> => {
  const { utxos } = await new TxBuilder({ network: NETWORK, provider }).readPayer(wallet.api);
  const [first] = utxos.map(toMeshUtxo);
  if (first === undefined) {
    throw new Error(
      `the wallet cannot be connected because ${wallet.name} has no funds on ${NETWORK}, and it needs some test ADA from the ${NETWORK} faucet`,
    );
  }
  const found = (await provider.fetchAddressUTxOs(first.output.address)).some(
    (utxo) =>
      utxo.input.txHash === first.input.txHash && utxo.input.outputIndex === first.input.outputIndex,
  );
  if (!found) {
    throw new Error(
      `the wallet cannot be connected because ${wallet.name} is on a network other than ${NETWORK}, and ${NETWORK} has to be selected in the network settings of ${wallet.name}`,
    );
  }
};

/**
 * walletSynced waits until the wallet lists an output of `txHash`. A wallet
 * indexes the chain on its own and can offer an input that a confirmed
 * transaction already spent, so the next transaction waits for it.
 *
 * It returns false when the wallet has not listed it by `timeoutMs`. The
 * transaction is confirmed by then, so a slow wallet does not fail it.
 */
export const walletSynced = async (
  wallet: Wallet,
  provider: PayrollProvider,
  txHash: string,
  timeoutMs = 180_000,
): Promise<boolean> => {
  const builder = new TxBuilder({ network: NETWORK, provider });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { utxos } = await builder.readPayer(wallet.api);
    if (utxos.map(toMeshUtxo).some((utxo) => utxo.input.txHash === txHash)) return true;
    await wait(3000);
  }
  return false;
};

/**
 * withLedgerReason turns a submission the ledger refused into an error that
 * carries the provider's answer, which names the ledger rule that failed. Mesh
 * keeps that answer as the cause of its own error. Other errors pass through.
 */
const withLedgerReason = (error: unknown): unknown => {
  const { code, cause } = error as { code?: string; cause?: unknown };
  if (code !== "REJECTED" || cause === undefined) return error;
  const answer = cause instanceof Error ? cause.message : String(cause);
  return new Error(`the ledger refused the transaction: ${answer}`);
};

/**
 * submitWithWallet signs `built` with the wallet, which chooses its own keys,
 * unless it already has every signature. It submits it through the provider,
 * and waits until the chain shows it and, for up to three minutes, until the
 * wallet does too when the transaction pays it something. It returns once the
 * chain confirms it even if the wallet is still behind. `onStep` receives the step in progress for the view, and
 * `onSubmitted` the transaction hash as soon as the provider accepts it, so
 * the view can keep track of it even if the wait fails. `onConfirmed` receives
 * the hash when the chain shows the transaction, before the wait for the
 * wallet. Every stage is also published for the transaction tracker, which a
 * failure clears.
 */
export const submitWithWallet = async (
  built: BuiltTx,
  wallet: Wallet,
  provider: PayrollProvider,
  onStep: (step: string) => void,
  onSubmitted?: (txHash: string) => void,
  onConfirmed?: (txHash: string) => void,
): Promise<string> => {
  const unsent = { walletName: wallet.name, txHash: null, sentAt: null, endedAt: null };
  try {
    onStep(`Sign in ${wallet.name}`);
    publishTx({ ...unsent, stage: "sign" });
    if (built.signedTx === undefined) await built.sign();
    onStep("Submitting");
    publishTx({ ...unsent, stage: "send" });
    try {
      await built.submit({ submitter: provider });
    } catch (error) {
      throw withLedgerReason(error);
    }
    const sent = { ...unsent, txHash: built.txHash, sentAt: Date.now() };
    onSubmitted?.(built.txHash);
    onStep("Waiting for confirmation");
    publishTx({ ...sent, stage: "block" });
    const own = await walletAddress(wallet, provider);
    const paid = built.outputs.some(({ address }) => address === own);
    await waitForTx(provider, built.txHash, paid ? own : undefined);
    onConfirmed?.(built.txHash);
    onStep(`Waiting for ${wallet.name} to sync`);
    publishTx({ ...sent, stage: "wallet" });
    if (paid) await walletSynced(wallet, provider, built.txHash);
    publishTx({ ...sent, stage: "done", endedAt: Date.now() });
    return built.txHash;
  } catch (error) {
    publishTx(null);
    throw error;
  }
};

/**
 * withReadRetry runs a chain read up to 10 times, 3 s apart. A public indexer
 * can answer with a rate limit or lag behind a transaction just submitted.
 */
export const withReadRetry = async <T>(read: () => Promise<T>): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (attempt >= 10) throw error;
      await wait(3000);
    }
  }
};
