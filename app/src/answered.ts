/**
 * answered returns the answer of `ask`, a read that is safe to ask twice. When
 * no answer comes within one of `waits`, in milliseconds, it asks once more,
 * and it waits for the last call without a limit.
 *
 * The first call that settles decides the result, so a late answer of an
 * earlier call is used, and an error of any call is the error of the read.
 */
export const answered = <T>(ask: () => Promise<T>, waits: readonly number[]): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const call = (round: number) => {
      const limit = waits[round];
      if (limit !== undefined) timer = setTimeout(() => call(round + 1), limit);
      Promise.resolve()
        .then(ask)
        .then(
          (answer) => {
            clearTimeout(timer);
            resolve(answer);
          },
          (error) => {
            clearTimeout(timer);
            reject(error);
          },
        );
    };
    call(0);
  });

/** The CIP-30 reads that a wallet answers without asking its user. */
const READS = new Set<PropertyKey>(["getChangeAddress", "getUtxos", "getNetworkId"]);

/** How long a wallet read waits for an answer before each new call, in milliseconds. */
const WALLET_WAITS = [2500, 8000];

/**
 * steadyReads returns the CIP-30 `api` with its reads asked again when the
 * wallet gives no answer. Lace can leave calls unanswered when several reach
 * it at once after a pause, and it answers the same calls when asked again.
 *
 * Every other member is the wallet's own, so a signature is asked for once.
 * A member the wallet does not let a wrapper replace is passed as it is.
 */
export const steadyReads = <Api extends object>(api: Api, waits: readonly number[] = WALLET_WAITS): Api =>
  new Proxy(api, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key, target);
      if (typeof member !== "function") return member;
      if (Reflect.getOwnPropertyDescriptor(target, key)?.configurable === false) return member;
      if (!READS.has(key)) return member.bind(target);
      return (...args: unknown[]) => answered(() => member.apply(target, args), waits);
    },
  });
