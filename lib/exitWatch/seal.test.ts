import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixtureCheck } from "@/lib/exitWatch/__fixtures__/check";
import { canonicalJson } from "@/lib/exitWatch/canonical";
import { checkDigest, SEAL_TTL_MS, sealCheck, verifyCheckSeal } from "@/lib/exitWatch/seal";

/* A saved check is the server's own figures: what the seal binds, what
   breaks it, and that it survives a browser's round trip unchanged. */

const KEY = createHash("sha256").update("test exit-watch seal key").digest();
const OTHER_KEY = createHash("sha256").update("another server").digest();
const NOW = Date.parse("2026-12-08T12:05:00.000Z");

describe("canonicalJson", () => {
  it("sorts keys at every level, keeps array order and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[3,{"y":2,"z":1}]},"b":1}');
    expect(canonicalJson([undefined, null, "x"])).toBe('[null,null,"x"]');
  });

  it("is the same text for an object, its JSON round trip, and the same object in another key order", () => {
    const check = fixtureCheck();
    const reversed = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(reversed) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reversed(item)])) : value;
    const reordered = reversed(check);
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(check));
    expect(canonicalJson(reordered)).toBe(canonicalJson(check));
    expect(canonicalJson(JSON.parse(JSON.stringify(check)))).toBe(canonicalJson(check));
  });
});

describe("the exit check seal", () => {
  const check = fixtureCheck({ checkedAt: "2026-12-08T12:00:00.000Z" });
  const seal = sealCheck("user-a", check, KEY);

  it("accepts the check it sealed, sent back through JSON with the seal still on it", () => {
    const sent = JSON.parse(JSON.stringify({ ...check, seal })) as unknown;
    const verdict = verifyCheckSeal({ userId: "user-a", check: sent, seal, now: NOW, key: KEY });
    expect(verdict).toMatchObject({ ok: true, digest: checkDigest(check) });
    if (verdict.ok) expect("seal" in verdict.check).toBe(false);
  });

  it("refuses an edited figure, another account, another server's key and a forged seal", () => {
    const edited = structuredClone(check);
    edited.steps[0]!.quote!.outAmount = "999999";
    expect(verifyCheckSeal({ userId: "user-a", check: edited, seal, now: NOW, key: KEY })).toMatchObject({ ok: false, code: "invalid_seal" });
    expect(verifyCheckSeal({ userId: "user-b", check, seal, now: NOW, key: KEY })).toMatchObject({ ok: false, code: "invalid_seal" });
    expect(verifyCheckSeal({ userId: "user-a", check, seal, now: NOW, key: OTHER_KEY })).toMatchObject({ ok: false, code: "invalid_seal" });
    for (const forged of [null, "", "abc", seal.toUpperCase(), `${seal.slice(0, -1)}0`]) {
      if (forged === seal) continue;
      expect(verifyCheckSeal({ userId: "user-a", check, seal: forged, now: NOW, key: KEY })).toMatchObject({ ok: false, code: "invalid_seal" });
    }
  });

  it("refuses a check too old to save, or dated in the future", () => {
    expect(verifyCheckSeal({ userId: "user-a", check, seal, now: Date.parse(check.checkedAt) + SEAL_TTL_MS + 1, key: KEY })).toMatchObject({ ok: false, code: "expired" });
    expect(verifyCheckSeal({ userId: "user-a", check, seal, now: Date.parse(check.checkedAt) - 120_000, key: KEY })).toMatchObject({ ok: false, code: "expired" });
  });

  it("refuses what is not an exit check before hashing it", () => {
    for (const value of [null, [], "x", { kind: "round_trip" }, { ...check, steps: [{ amount: "1.5" }] }, { ...check, position: { ...check.position, mint: "not-a-mint" } }]) {
      expect(verifyCheckSeal({ userId: "user-a", check: value, seal, now: NOW, key: KEY })).toMatchObject({ ok: false, code: "invalid_check" });
    }
  });

  it("gives the same digest for the same check, so a second save is the same row", () => {
    expect(checkDigest(JSON.parse(JSON.stringify(check)) as typeof check)).toBe(checkDigest(check));
    expect(checkDigest(fixtureCheck({ checkedAt: "2026-12-08T12:00:01.000Z" }))).not.toBe(checkDigest(check));
  });
});
