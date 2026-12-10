import { useMemo, useState } from "react";
import { deserializeAddress } from "@meshsdk/core";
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
import { EmployerView } from "./EmployerView";
import { Home } from "./Home";
import { InvestorView } from "./InvestorView";
import { decodePayrollId, knownPayrolls, rememberPayroll } from "./payrolls";

const demo = deployed as SettingsDeployment;

/** openPayrolls reads `?payroll=` into the known payrolls and lists them. */
const openPayrolls = (): { payrolls: SettingsDeployment[]; linked: boolean; error: string | null } => {
  const id = new URLSearchParams(window.location.search).get("payroll");
  let error: string | null = null;
  if (id !== null) {
    try {
      rememberPayroll(window.localStorage, decodePayrollId(id));
    } catch (cause) {
      error = (cause as Error).message;
    }
  }
  return { payrolls: knownPayrolls(window.localStorage, demo), linked: id !== null, error };
};

type Tab = "payslips" | "payrolls" | "market";

export const App = () => {
  const provider = useMemo(createProvider, []);
  const opened = useMemo(openPayrolls, []);
  const wallets = useMemo(installedWallets, []);
  const [payrolls, setPayrolls] = useState(opened.payrolls);
  const [tab, setTab] = useState<Tab>(opened.linked ? "payslips" : "payrolls");
  const [openPayroll, setOpenPayroll] = useState<SettingsDeployment | null>(null);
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

  const created = (deployment: SettingsDeployment) => {
    rememberPayroll(window.localStorage, deployment);
    setPayrolls(knownPayrolls(window.localStorage, demo));
    setOpenPayroll(deployment);
  };

  const walletKeyHash = address === null ? "" : (deserializeAddress(address).pubKeyHash ?? "");

  return (
    <main>
      <header className="top">
        <div>
          <h1>accrued</h1>
          <p className="muted">Your salary accrues every second. Claim it whenever you want.</p>
        </div>
        <span className="network">{NETWORK}</span>
      </header>

      {opened.error && <p className="error">{opened.error}</p>}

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

      {wallet && ready && address && (
        <>
          <nav className="tabs">
            <button className={tab === "payslips" ? "active" : ""} onClick={() => setTab("payslips")}>
              Your payslips
            </button>
            <button className={tab === "payrolls" ? "active" : ""} onClick={() => setTab("payrolls")}>
              Your payrolls
            </button>
            <button className={tab === "market" ? "active" : ""} onClick={() => setTab("market")}>
              Market
            </button>
          </nav>
          {tab === "payslips" && <EmployeeView wallet={wallet} provider={provider} payrolls={payrolls} />}
          {tab === "market" && (
            <InvestorView wallet={wallet} provider={provider} payrolls={payrolls} walletAddress={address} />
          )}
          {tab === "payrolls" &&
            (openPayroll === null ? (
              <Home
                wallet={wallet}
                provider={provider}
                payrolls={payrolls}
                demo={demo}
                walletKeyHash={walletKeyHash}
                onOpen={setOpenPayroll}
                onCreated={created}
              />
            ) : (
              <EmployerView
                key={openPayroll.seedUtxo.txHash}
                wallet={wallet}
                provider={provider}
                deployment={openPayroll}
                walletAddress={address}
                walletKeyHash={walletKeyHash}
                onBack={() => setOpenPayroll(null)}
              />
            ))}
        </>
      )}
    </main>
  );
};
