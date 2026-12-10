import { useMemo, useState } from "react";
import type { SettingsDeployment } from "accrued-off-chain";
import deployed from "../../off-chain/settings.json";
import {
  connectWallet,
  createProvider,
  installedWallets,
  NETWORK,
  type Wallet,
  walletAddress,
  walletOnNetwork,
} from "./chain";
import { EmployeeView } from "./EmployeeView";
import { decodePayrollId, knownPayrolls, rememberPayroll } from "./payrolls";

/** openPayrolls reads `?payroll=` into the known payrolls and lists them. */
const openPayrolls = (): { payrolls: SettingsDeployment[]; error: string | null } => {
  const id = new URLSearchParams(window.location.search).get("payroll");
  let error: string | null = null;
  if (id !== null) {
    try {
      rememberPayroll(window.localStorage, decodePayrollId(id));
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  return { payrolls: knownPayrolls(window.localStorage, deployed as SettingsDeployment), error };
};

export const App = () => {
  const provider = useMemo(createProvider, []);
  const { payrolls, error: linkError } = useMemo(openPayrolls, []);
  const wallets = useMemo(installedWallets, []);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const connect = async (key: string) => {
    setError(null);
    setConnecting(true);
    try {
      const connected = await connectWallet(key);
      setWallet(connected);
      setAddress(await walletAddress(connected, provider));
      await walletOnNetwork(connected, provider);
      setReady(true);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setConnecting(false);
    }
  };

  return (
    <main>
      <header className="top">
        <div>
          <h1>accrued</h1>
          <p className="muted">Your salary accrues every second. Claim it whenever you want.</p>
        </div>
        <span className="network">{NETWORK}</span>
      </header>

      {linkError && <p className="error">{linkError}</p>}

      {wallet === null ? (
        <section className="connect">
          {wallets.length === 0 ? (
            <p className="muted">
              Install a Cardano wallet such as Lace, select {NETWORK} in its network settings and
              reload this page.
            </p>
          ) : (
            wallets.map(({ key, name }) => (
              <button key={key} onClick={() => void connect(key)} disabled={connecting}>
                Connect {name}
              </button>
            ))
          )}
        </section>
      ) : (
        <p className="muted wallet">
          {wallet.name} · <code>{address ?? "…"}</code>
        </p>
      )}

      {error && <p className="error">{error}</p>}

      {wallet && ready && <EmployeeView wallet={wallet} provider={provider} payrolls={payrolls} />}
    </main>
  );
};
