import type { PartEntry, TxPart } from "@meshsdk/core";

/**
 * mergeParts joins the parts of several actions into the parts of one
 * transaction. A Mesh v2 transaction holds a single validity interval, a
 * single withdrawal per reward address and a single guard per key, so
 * mergeParts keeps the first of each and drops the repeats. The actions it
 * joins share the same `validFrom`.
 *
 * Nested lists are flattened and empty entries (`false`, `null`,
 * `undefined`) are dropped.
 */
export function mergeParts(...lists: PartEntry[][]): TxPart[] {
  const merged: TxPart[] = [];
  let hasValidity = false;
  const rewardAccounts = new Set<string>();
  const guards = new Set<string>();
  const visit = (entry: PartEntry): void => {
    if (!entry) return;
    if (Array.isArray(entry)) {
      entry.forEach(visit);
      return;
    }
    const part = entry as TxPart;
    if (part.kind === "validity") {
      if (hasValidity) return;
      hasValidity = true;
    }
    if (part.kind === "withdrawal") {
      const { witness } = part;
      const account =
        part.rewardAddress ?? stableJson(witness.type === "plutus" ? witness.script : witness);
      if (rewardAccounts.has(account)) return;
      rewardAccounts.add(account);
    }
    if (part.kind === "guard") {
      if (guards.has(part.credential.value)) return;
      guards.add(part.credential.value);
    }
    merged.push(part);
  };
  lists.forEach(visit);
  return merged;
}

/** stableJson renders a withdrawal's script as a key, with bigints as strings. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? v.toString() : v));
}
