import { KoiosProvider as MeshKoiosProvider, type UTxO } from "@meshsdk/core";

// Koios is the provider when neither a devnet nor a Demeter key is configured,
// and the one the frontend reaches through its hosting proxy. This class
// changes five behaviours of Mesh's KoiosProvider:
//
//   - fetchAddressUTxOs fails on any answer that is not 200, where Mesh
//     returns an empty list, so a rate limit never looks like an empty wallet;
//   - fetchUTxOs lists the outputs of a transaction in their order in it,
//     which Koios does not keep;
//   - the client built from a URL sends no `authorization` header without a
//     token, where Mesh sends `Bearer undefined` and Koios answers 403;
//   - `get("blocks/latest")` answers from Koios' `tip`, so `chainTime` reads
//     the chain's time the same way on every provider;
//   - submitTx sends the same bytes again while Koios cannot reach its node,
//     an answer Mesh would take for a refusal of the ledger.
//
// The overrides use members that Mesh declares private, through a cast.

type AxiosLike = {
  get(url: string): Promise<{ data: unknown; status: number }>;
  post(url: string, body: unknown): Promise<{ data: unknown; status: number }>;
  defaults: { headers: Record<string, unknown> };
};
type KoiosInternals = {
  _axiosInstance: AxiosLike;
  toUTxO(utxo: unknown, address: string): UTxO;
};

const internals = (provider: MeshKoiosProvider) => provider as unknown as KoiosInternals;

// The tag of Koios' answer when its node cannot be reached.
const NODE_UNREACHABLE = "TxCmdTxSubmitConnectionError";
const SUBMIT_ATTEMPTS = 4;

function httpStatus(error: unknown): number | undefined {
  const status = (error as { response?: { status?: unknown } })?.response?.status;
  return typeof status === "number" ? status : undefined;
}

export class KoiosProvider extends MeshKoiosProvider {
  /**
   * The provider of a Koios network ("preview", "preprod", "api"), or of a
   * Koios URL such as a proxy path. `token` is the optional Koios API token.
   */
  constructor(networkOrUrl: string, token?: string) {
    if (networkOrUrl.startsWith("http")) {
      super(networkOrUrl);
      const headers = internals(this)._axiosInstance.defaults.headers;
      if (token) headers.Authorization = `Bearer ${token}`;
      else delete headers.Authorization;
    } else {
      super(networkOrUrl as "preview", token as string);
    }
  }

  /**
   * fetchAddressUTxOs lists the UTxOs at `address`, holding `asset` when
   * given. It throws when Koios does not answer 200, with the HTTP status in
   * the error's `status` field.
   */
  override async fetchAddressUTxOs(address: string, asset?: string): Promise<UTxO[]> {
    const { _axiosInstance } = internals(this);
    let response: { data: unknown; status: number };
    try {
      response = await _axiosInstance.post("address_info", { _addresses: [address] });
    } catch (error) {
      const status = httpStatus(error);
      throw Object.assign(
        new Error(`the UTxOs of ${address} cannot be read because Koios answered ${status ?? "with no response"}`),
        { status },
      );
    }
    if (response.status !== 200 || !Array.isArray(response.data)) {
      throw Object.assign(
        new Error(`the UTxOs of ${address} cannot be read because Koios answered ${response.status}`),
        { status: response.status },
      );
    }
    const utxos = (response.data as { utxo_set: unknown[] }[])
      .flatMap((info) => info.utxo_set)
      .map((utxo) => internals(this).toUTxO(utxo, address));
    return asset === undefined
      ? utxos
      : utxos.filter((utxo) => utxo.output.amount.some((a) => a.unit === asset));
  }

  /** fetchUTxOs lists the outputs of the transaction `hash` by index, or only the one at `index`. */
  override async fetchUTxOs(hash: string, index?: number): Promise<UTxO[]> {
    const outputs = await super.fetchUTxOs(hash, index);
    return outputs.sort((a, b) => a.input.outputIndex - b.input.outputIndex);
  }

  /** Milliseconds submitTx waits before each new delivery of the same bytes. */
  submitRetryDelayMs = 3_000;

  /**
   * submitTx delivers the signed transaction `tx` and returns its hash.
   * Koios answers 400, the status of a ledger refusal, when its node cannot
   * be reached, so this method sends the same bytes again, up to
   * SUBMIT_ATTEMPTS times in all, while the answer says so. Sending the same
   * bytes again cannot pay twice, because both deliveries are one
   * transaction.
   *
   * When Koios never reaches its node, it throws an error of kind
   * "unavailable", which tells Mesh that the outcome is unknown and not a
   * refusal. Any other failure is thrown as Mesh reports it.
   */
  override async submitTx(tx: string): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await super.submitTx(tx);
      } catch (error) {
        if (!String((error as Error)?.message ?? error).includes(NODE_UNREACHABLE)) throw error;
        if (attempt >= SUBMIT_ATTEMPTS)
          throw Object.assign(
            new Error(`the transaction cannot be submitted because Koios could not reach its node in ${attempt} attempts`),
            { kind: "unavailable", retryable: true, cause: error },
          );
        await new Promise((resolve) => setTimeout(resolve, this.submitRetryDelayMs * attempt));
      }
    }
  }

  /**
   * get reads a Koios endpoint. For "blocks/latest" it reads `tip` and
   * answers with the latest block's `time` in seconds, its `slot` and its
   * `height`, the fields of the Blockfrost endpoint of the same name.
   */
  override async get(url: string): Promise<any> {
    if (url !== "blocks/latest") return super.get(url);
    const [tip] = (await super.get("tip")) as {
      block_time: number;
      abs_slot: number;
      block_no: number;
    }[];
    if (tip === undefined) throw new Error("the chain's time cannot be read because Koios returned no tip");
    return { time: tip.block_time, slot: tip.abs_slot, height: tip.block_no };
  }
}
