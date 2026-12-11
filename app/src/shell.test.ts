import { describe, expect, it } from "vitest";
import shell from "../index.html?raw";
import landing from "./Landing.tsx?raw";

const text = (source: string, pattern: RegExp) => source.match(pattern)?.[1].replace(/\s+/g, " ").trim();

describe("the page shell in index.html", () => {
  it("repeats the headline of the landing", () => {
    const headline = text(landing, /<h1>([^<]+)<\/h1>/);
    expect(headline).toBeTruthy();
    expect(text(shell, /<h1>([^<]+)<\/h1>/)).toBe(headline);
  });

  it("repeats the lead of the landing", () => {
    const lead = text(landing, /<p className="lead">([^<]+)<\/p>/);
    expect(lead).toBeTruthy();
    expect(text(shell, /<p class="lead">([^<]+)<\/p>/)).toBe(lead);
  });
});
