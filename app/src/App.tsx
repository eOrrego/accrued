import { useEffect, useMemo, useRef, useState } from "react";
import { deserializeAddress } from "@meshsdk/core";
import type { Approval, SettingsDeployment } from "accrued-off-chain";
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
import { BreakIt } from "./BreakIt";
import { EmployeeView } from "./EmployeeView";
import { EmployerView } from "./EmployerView";
import { CopyButton } from "./Feedback";
import { Home } from "./Home";
import { InvestorView } from "./InvestorView";
import { Landing } from "./Landing";
import { decodePayrollId, encodePayrollId, knownPayrolls, rememberPayroll } from "./payrolls";
import { rememberPeriod } from "./periods";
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

/** The hash of the view where a visitor tries forbidden transactions, with or without a wallet. */
const BREAK_IT = "#break-it";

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
  const [breakIt, setBreakIt] = useState(() => window.location.hash === BREAK_IT);

  useEffect(() => {
    const route = () => setBreakIt(window.location.hash === BREAK_IT);
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);

  useEffect(() => {
    // A hash that names a section of the other view scrolls to it once that view renders.
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [breakIt]);

  useEffect(() => {
    const root = document.documentElement;
    const scroll = () => root.classList.toggle("scrolled", window.scrollY > 0);
    const visibility = () => root.classList.toggle("hidden-tab", document.hidden);
    scroll();
    visibility();
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  const activeTab = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // After a view replaces the initiating button, resume keyboard navigation at the active tab.
    if (document.activeElement === document.body) activeTab.current?.focus();
  }, [wallet, tab, openPayroll]);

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

  /** Keeps the payroll, and the period of a payment, that this wallet sent for its team. */
  const approved = (deployment: SettingsDeployment, approval: Approval, txHash: string) => {
    rememberPayroll(window.localStorage, deployment);
    setPayrolls(knownPayrolls(window.localStorage, demo));
    if (approval.kind !== "pay") return;
    const { salaries } = approval;
    rememberPeriod(window.localStorage, {
      payrollId: encodePayrollId(deployment),
      txHash,
      paidAt: Date.now(),
      endTime: Math.max(...salaries.map(({ datum }) => datum.endTime)),
      asset: salaries[0].datum.vesting[0],
      employees: salaries.map(({ address, datum }) => ({
        address,
        amount: datum.vesting[0].total.toString(),
      })),
    });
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
          <a href={BREAK_IT} aria-current={breakIt ? "page" : undefined}>
            Try to break it
          </a>
          <a href={REPOSITORY} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
        {wallet !== null && address !== null && (
          <CopyButton
            className="wallet-chip"
            value={address}
            label={`Copy ${wallet.name} ${shortAddress(address)} wallet address`}
          >
            {wallet.name}
            <code>{shortAddress(address)}</code>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
              <rect x="5" y="5" width="9" height="9" rx="2" />
              <path d="M3 11H2V2h9v1" />
            </svg>
          </CopyButton>
        )}
      </header>

      {opened.error && <p className="error" role="alert">{opened.error}</p>}

      {breakIt ? (
        <>
          <a className="quiet" href="#">
            Back to the app
          </a>
          <BreakIt provider={provider} demo={demo} />
        </>
      ) : wallet === null || address === null ? (
        <Landing
          demo={demo}
          provider={provider}
          wallets={wallets}
          connecting={connecting}
          error={error}
          onConnect={(key) => void connect(key)}
        />
      ) : (
        <>
          <h1 className="sr-only">accrued</h1>
          <nav className="tabs" aria-label="Workspace">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                ref={tab === id ? activeTab : undefined}
                aria-current={tab === id ? "page" : undefined}
                className={tab === id ? "active" : ""}
                onClick={() => setTab(id)}
              >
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
            <InvestorView
              wallet={wallet}
              provider={provider}
              payrolls={payrolls}
              walletAddress={address}
              onPayslips={() => setTab("payslips")}
            />
          )}
          {tab === "payrolls" &&
            (openPayroll === null ? (
              <Home
                wallet={wallet}
                provider={provider}
                payrolls={payrolls}
                demo={demo}
                walletAddress={address}
                walletKeyHash={walletKeyHash}
                onOpen={setOpenPayroll}
                onCreated={created}
                onApproved={approved}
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
