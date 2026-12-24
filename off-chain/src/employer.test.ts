import { describe, expect, it } from "vitest";
import type { TxPart } from "@meshsdk/core";

import {
  approvalParts,
  employerCredential,
  isMember,
  MAX_TEAM_MEMBERS,
  teamOf,
  teamScript,
} from "./employer.js";

const key = (i: number) => i.toString(16).padStart(2, "0").repeat(28);
const [ANA, BRUNO, CARLA, DARIO] = [key(1), key(2), key(3), key(4)];
const kinds = (parts: unknown[]) => (parts as TxPart[]).map((part) => part.kind);
const guards = (parts: unknown[]) =>
  (parts as TxPart[]).flatMap((part) => (part.kind === "guard" ? [part.credential.value] : []));

describe("teamOf", () => {
  it("makes the same team from the same members in any order", () => {
    expect(teamOf(2, [CARLA, ANA, BRUNO])).toEqual(teamOf(2, [ANA, BRUNO, CARLA]));
    expect(employerCredential(teamOf(2, [CARLA, ANA, BRUNO]))).toEqual(
      employerCredential(teamOf(2, [BRUNO, CARLA, ANA])),
    );
  });

  it.each([
    ["one member", 1, [ANA], /between 2 and/],
    ["too many members", 1, Array.from({ length: MAX_TEAM_MEMBERS + 1 }, (_, i) => key(i)), /between 2 and/],
    ["a repeated member", 2, [ANA, ANA, BRUNO], /must not repeat/],
    ["no approvals", 0, [ANA, BRUNO], /between 1 and 2/],
    ["more approvals than members", 3, [ANA, BRUNO], /between 1 and 2/],
    ["half an approval", 1.5, [ANA, BRUNO], /between 1 and 2/],
    ["a malformed key hash", 1, [ANA, "ab"], /payment key hashes/],
  ])("rejects %s", (_, required, members, message) => {
    expect(() => teamOf(required, members)).toThrow(message);
  });
});

describe("employerCredential", () => {
  it("is the key of one person and the script of a team", () => {
    expect(employerCredential({ kind: "key", hash: ANA })).toEqual({ kind: "key", hash: ANA });
    const { kind, hash } = employerCredential(teamOf(2, [ANA, BRUNO, CARLA]));
    expect(kind).toBe("script");
    expect(hash).toMatch(/^[0-9a-f]{56}$/);
  });

  it("changes with the number of approvals and with the members", () => {
    const hashes = [
      teamOf(1, [ANA, BRUNO, CARLA]),
      teamOf(2, [ANA, BRUNO, CARLA]),
      teamOf(2, [ANA, BRUNO, DARIO]),
      teamOf(2, [ANA, BRUNO]),
    ].map((team) => employerCredential(team).hash);
    expect(new Set(hashes).size).toBe(4);
  });

  it("needs the given number of the members' keys", () => {
    expect(teamScript(teamOf(2, [ANA, BRUNO, CARLA]))).toEqual({
      type: "atLeast",
      required: 2,
      scripts: [ANA, BRUNO, CARLA].map((keyHash) => ({ type: "sig", keyHash })),
    });
  });
});

describe("approvalParts", () => {
  const team = teamOf(2, [ANA, BRUNO, CARLA]);

  it("asks one key for its signature", () => {
    const parts = approvalParts({ kind: "key", hash: ANA });
    expect(kinds(parts)).toEqual(["guard"]);
    expect(guards(parts)).toEqual([ANA]);
  });

  it("withdraws with the script of a team and asks its approvers to sign", () => {
    const parts = approvalParts(team, [CARLA, ANA]);
    expect(kinds(parts)).toEqual(["withdrawal", "guard", "guard"]);
    expect(guards(parts)).toEqual([CARLA, ANA]);
  });

  it.each([
    ["none", undefined],
    ["too few", [ANA]],
    ["too many", [ANA, BRUNO, CARLA]],
    ["the same one twice", [ANA, ANA]],
    ["a stranger", [ANA, DARIO]],
  ])("rejects approvers that are %s", (_, approvers) => {
    expect(() => approvalParts(team, approvers)).toThrow(/cannot be approved/);
  });
});

describe("isMember", () => {
  it("knows the holder of the key and the members of the team", () => {
    expect(isMember({ kind: "key", hash: ANA }, ANA)).toBe(true);
    expect(isMember({ kind: "key", hash: ANA }, BRUNO)).toBe(false);
    expect(isMember(teamOf(1, [ANA, BRUNO]), BRUNO)).toBe(true);
    expect(isMember(teamOf(1, [ANA, BRUNO]), CARLA)).toBe(false);
  });
});
