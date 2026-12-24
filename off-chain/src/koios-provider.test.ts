import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { KoiosProvider } from "./koios-provider.js";

// A local HTTP server stands in for Koios, so the tests exercise the
// provider's real requests and answers.
let server: Server | undefined;
afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

async function koios(
  answer: (path: string) => { status: number; body: unknown },
): Promise<{ url: string; requests: { path: string; headers: IncomingHttpHeaders }[] }> {
  const requests: { path: string; headers: IncomingHttpHeaders }[] = [];
  server = createServer((req, res) => {
    requests.push({ path: req.url ?? "", headers: req.headers });
    const { status, body } = answer(req.url ?? "");
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, requests };
}

describe("KoiosProvider", () => {
  it("fetchAddressUTxOs fails when the POST answers 429", async () => {
    const { url } = await koios(() => ({ status: 429, body: "Too Many Requests" }));
    await expect(new KoiosProvider(url).fetchAddressUTxOs("addr_test1x")).rejects.toMatchObject({
      status: 429,
      message: "the UTxOs of addr_test1x cannot be read because Koios answered 429",
    });
  });

  it("sends no authorization header without a token, and the token when given", async () => {
    const { url, requests } = await koios(() => ({ status: 200, body: [] }));
    await expect(new KoiosProvider(url).fetchAddressUTxOs("addr_test1x")).resolves.toEqual([]);
    await new KoiosProvider(url, "secret").fetchAddressUTxOs("addr_test1x");
    expect(requests.map((r) => r.headers.authorization)).toEqual([undefined, "Bearer secret"]);
  });

  it("fetchUTxOs lists the outputs in the order of the transaction", async () => {
    const output = (tx_index: number) => ({
      tx_hash: "ab".repeat(32),
      tx_index,
      value: "1000000",
      asset_list: [],
      payment_addr: { bech32: "addr_test1x" },
    });
    const { url } = await koios(() => ({ status: 200, body: [{ outputs: [0, 2, 4, 3, 1].map(output) }] }));
    const outputs = await new KoiosProvider(url).fetchUTxOs("ab".repeat(32));
    expect(outputs.map((u) => u.input.outputIndex)).toEqual([0, 1, 2, 3, 4]);
  });

  it("answers blocks/latest from the tip", async () => {
    const { url, requests } = await koios(() => ({
      status: 200,
      body: [{ block_time: 1_765_000_000, abs_slot: 123, block_no: 45 }],
    }));
    await expect(new KoiosProvider(url).get("blocks/latest")).resolves.toEqual({
      time: 1_765_000_000,
      slot: 123,
      height: 45,
    });
    expect(requests.map((r) => r.path)).toEqual(["/tip"]);
  });

  // The body Koios answers, with status 400, when its node cannot be reached.
  const unreachable = { contents: { contents: "Network.Socket.connect: <socket: 14>: does not exist", tag: "TxCmdTxSubmitConnectionError" }, tag: "TxSubmitFail" };
  const refused = { contents: { contents: { contents: { error: ["MissingVKeyWitnessesUTXOW"], kind: "ShelleyTxValidationError" } } }, tag: "TxSubmitFail" };

  it("submitTx sends the same bytes again while Koios cannot reach its node", async () => {
    let answers = 0;
    const { url, requests } = await koios(() =>
      ++answers < 3 ? { status: 400, body: unreachable } : { status: 202, body: "ab".repeat(32) },
    );
    const provider = new KoiosProvider(url);
    provider.submitRetryDelayMs = 0;
    await expect(provider.submitTx("84a0")).resolves.toBe("ab".repeat(32));
    expect(requests.map((r) => r.path)).toEqual(["/submittx", "/submittx", "/submittx"]);
  });

  it("submitTx reports an unknown outcome when Koios never reaches its node", async () => {
    const { url, requests } = await koios(() => ({ status: 400, body: unreachable }));
    const provider = new KoiosProvider(url);
    provider.submitRetryDelayMs = 0;
    await expect(provider.submitTx("84a0")).rejects.toMatchObject({ kind: "unavailable", retryable: true });
    expect(requests).toHaveLength(4);
  });

  it("submitTx fails at once when the ledger refuses the transaction", async () => {
    const { url, requests } = await koios(() => ({ status: 400, body: refused }));
    const provider = new KoiosProvider(url);
    provider.submitRetryDelayMs = 0;
    await expect(provider.submitTx("84a0")).rejects.toThrow(/MissingVKeyWitnessesUTXOW/);
    expect(requests).toHaveLength(1);
  });
});
