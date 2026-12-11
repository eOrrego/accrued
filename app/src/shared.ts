import { useEffect, useState } from "react";
import { NETWORK } from "./chain";

/** The block explorer of the app's network. */
export const explorer =
  NETWORK === "mainnet" ? "https://cardanoscan.io" : `https://${NETWORK}.cardanoscan.io`;

/** formatTime writes POSIX milliseconds as a local date and time. */
export const formatTime = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });

/** useNow returns the local clock, updated every second. */
export const useNow = () => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
};

/** formatDay writes POSIX milliseconds as a local date. */
export const formatDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { dateStyle: "medium" });

/** shortAddress keeps the start and the end of a bech32 address. */
export const shortAddress = (address: string) => `${address.slice(0, 15)}…${address.slice(-6)}`;

/** The repository of the project. */
export const REPOSITORY = "https://github.com/eOrrego/accrued";
