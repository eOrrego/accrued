import { describe, expect, it } from "vitest";
import { decimalsFor, millionthsPerUnit, wheelPositions, wholeDigitsFor } from "./wheels";

describe("decimalsFor", () => {
  it("shows four decimals for 1000 ADA over 30 days", () => {
    expect(decimalsFor(1_000_000_000 / (30 * 86_400))).toBe(4);
  });

  it("shows two decimals for 10 ADA over two minutes", () => {
    expect(decimalsFor(10_000_000 / 120)).toBe(2);
  });

  it("never shows more than the six decimals of ADA", () => {
    expect(decimalsFor(0.5)).toBe(6);
  });

  it("shows no decimals when whole ADA go by every second", () => {
    expect(decimalsFor(50_000_000)).toBe(0);
  });

  it("shows all six decimals for a salary that does not move", () => {
    expect(decimalsFor(0)).toBe(6);
  });
});

describe("millionthsPerUnit", () => {
  it("is one for an asset with six decimals and a million for one without decimals", () => {
    expect(millionthsPerUnit(6)).toBe(1);
    expect(millionthsPerUnit(0)).toBe(1_000_000);
  });
});

describe("wholeDigitsFor", () => {
  it("sizes the whole part for the largest amount", () => {
    expect(wholeDigitsFor(1_000_000_000)).toBe(4);
    expect(wholeDigitsFor(999_999_999)).toBe(3);
  });

  it("keeps one wheel for amounts under 1 ADA", () => {
    expect(wholeDigitsFor(500_000)).toBe(1);
  });
});

describe("wheelPositions", () => {
  it("rests every wheel on its digit for an exact amount", () => {
    // 42.7300 ADA with two whole wheels and four decimals.
    expect(wheelPositions(42_730_000, 2, 4)).toEqual([4, 2, 7, 3, 0, 0]);
  });

  it("turns only the last wheel between two digits", () => {
    // 1.25 ADA shown with one decimal: the last wheel is halfway from 2 to 3.
    expect(wheelPositions(1_250_000, 1, 1)).toEqual([1, 2.5]);
  });

  it("carries the turn to the left while a wheel passes from 9 to 0", () => {
    // 199.5 with no decimals: the last wheel is halfway from 9 to 0, and it drags the other two.
    expect(wheelPositions(199_500_000, 3, 0)).toEqual([1.5, 9.5, 9.5]);
  });

  it("does not move the wheel to the left before the 9", () => {
    expect(wheelPositions(18_500_000, 2, 0)).toEqual([1, 8.5]);
  });

  it("rests on the digits with rolling off", () => {
    expect(wheelPositions(199_500_000, 3, 0, false)).toEqual([1, 9, 9]);
  });

  it("shows zero for a negative amount", () => {
    expect(wheelPositions(-5, 1, 2)).toEqual([0, 0, 0]);
  });
});
