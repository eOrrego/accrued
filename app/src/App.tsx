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
import { Landing } from "./Landing";
import { decodePayrollId, knownPayrolls, rememberPayroll } from "./payrolls";
import { REPOSITORY, shortAddress } from "./shared";
import { TxTracker } from "./TxTracker";

const demo = deployed as SettingsDeployment;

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
  return { payrolls: knownPayrolls(window.localStorage, demo), error };
};

const TABS = [
  { id: "payslips", label: "Your payslips" },
  { id: "payrolls", label: "Your payrolls" },
  { id: "market", label: "Market" },
] as const;

type Tab = (typeof TABS)[number]["id"];

export const App = () => {
  const provider = useMemo(createProvider, []);
  const opened = useMemo(openPayrolls, []);
  const wallets = useMemo(installedWallets, []);
  const [payrolls, setPayrolls] = useState(opened.payrolls);
  const [tab, setTab] = useState<Tab>("payslips");
  const [openPayroll, setOpenPayroll] = useState<SettingsDeployment | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const connect = async (key: string) => {
    setError(null);
    setConnecting(true);
    try {
      const connected = await connectWallet(key);
      const connectedAddress = await walletAddress(connected, provider);
      await walletOnNetwork(connected, provider);
      setAddress(connectedAddress);
      setWallet(connected);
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
        <a className="brand" href={window.location.pathname}>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" />
            <circle cx="16" cy="16" r="8" />
            <path d="M16 8A8 8 0 1 1 8 16" />
          </svg>
          accrued
        </a>
        <span className="network">{NETWORK}</span>
        <nav className="top-links">
          {wallet === null && <a href="#how">How it works</a>}
          <a href={REPOSITORY} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
        {wallet !== null && address !== null && (
          <button
            className="wallet-chip"
            title={`${address}. Click to copy it.`}
            onClick={() => void navigator.clipboard.writeText(address)}
          >
            {wallet.name}
            <code>{shortAddress(address)}</code>
          </button>
        )}
      </header>

      {opened.error && <p className="error">{opened.error}</p>}

      {wallet === null || address === null ? (
        <Landing
          provider={provider}
          wallets={wallets}
          connecting={connecting}
          error={error}
          onConnect={(key) => void connect(key)}
        />
      ) : (
        <>
          <nav className="tabs">
            {TABS.map(({ id, label }) => (
              <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </nav>
          {tab === "payslips" && (
            <EmployeeView
              wallet={wallet}
              provider={provider}
              payrolls={payrolls}
              onStart={() => setTab("payrolls")}
            />
          )}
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
                onPaid={() => setTab("payslips")}
              />
            ))}
        </>
      )}
      <TxTracker />
    </main>
  );
};
