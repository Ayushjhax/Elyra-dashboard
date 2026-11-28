import { describe, expect, it } from "vitest";
import { validateRule } from "@/lib/scout/autobuy";
import { readLinkBox } from "@/lib/scout/link";
import { ruleFormProblem, type RuleNumbers } from "@/lib/scout/ruleForm";

/* ---------------------------------------------------------------------------
   Scout's two forms, checked before anything is sent: the Read tab's link
   box, and the auto-buy rule form held to the server's own `validateRule`.
--------------------------------------------------------------------------- */

describe("the link box", () => {
  it("takes up to three links, one per line", () => {
    const box = readLinkBox("https://www.youtube.com/watch?v=dQw4w9WgXcQ\nhttps://x.com/a/status/1790000000000000000\n\nhttps://example.com/news", 3);
    expect(box.problem).toBeNull();
    expect(box.links).toHaveLength(3);
  });

  it("counts a repeated link once", () => {
    expect(readLinkBox("https://example.com/a\nhttps://example.com/a", 3)).toEqual({ links: ["https://example.com/a"], problem: null });
  });

  it("refuses a fourth link rather than dropping it", () => {
    const box = readLinkBox("https://a.com/1\nhttps://b.com/2\nhttps://c.com/3\nhttps://d.com/4", 3);
    expect(box.problem).toEqual({ kind: "too_many", extra: 1 });
  });

  it("names an entry that is not a link Scout reads", () => {
    expect(readLinkBox("https://example.com/a\nhello", 3).problem).toEqual({ kind: "not_link", entry: "hello" });
    expect(readLinkBox("http://192.168.0.1/admin", 3).problem).toEqual({ kind: "not_link", entry: "http://192.168.0.1/admin" });
  });

  it("is empty, not wrong, when nothing is pasted", () => {
    expect(readLinkBox("  \n ", 3)).toEqual({ links: [], problem: null });
  });
});

describe("the auto-buy form", () => {
  const base: RuleNumbers = { trigger: "smart_money", minWallets: 4, sizeUsd: 100, leverage: 2, takeProfitPct: 6, stopLossPct: 3, maxPerDay: 2 };
  const server = (rule: RuleNumbers) => "rule" in validateRule({ ...rule, name: "Rule", side: "long", coins: [], mode: "paper" });

  it("accepts the form's defaults", () => {
    expect(ruleFormProblem(base)).toBeNull();
  });

  it("names the field out of bounds", () => {
    expect(ruleFormProblem({ ...base, minWallets: 2 })).toEqual({ field: "minWallets", kind: "range" });
    expect(ruleFormProblem({ ...base, sizeUsd: 5 })).toEqual({ field: "sizeUsd", kind: "range" });
    expect(ruleFormProblem({ ...base, leverage: 1.5 })).toEqual({ field: "leverage", kind: "range" });
    expect(ruleFormProblem({ ...base, takeProfitPct: 0 })).toEqual({ field: "takeProfitPct", kind: "range" });
    expect(ruleFormProblem({ ...base, stopLossPct: 30 })).toEqual({ field: "stopLossPct", kind: "range" });
    expect(ruleFormProblem({ ...base, maxPerDay: 6 })).toEqual({ field: "maxPerDay", kind: "range" });
    expect(ruleFormProblem({ ...base, sizeUsd: Number.NaN })).toEqual({ field: "sizeUsd", kind: "range" });
  });

  it("refuses a stop the position would be liquidated before", () => {
    expect(ruleFormProblem({ ...base, leverage: 5, stopLossPct: 16 })).toEqual({ field: "stopLossPct", kind: "liquidation" });
  });

  it("ignores the wallet count for a listing rule, as the server does", () => {
    expect(ruleFormProblem({ ...base, trigger: "listing", minWallets: 0 })).toBeNull();
  });

  it("gives the server's verdict on every case", () => {
    const cases: RuleNumbers[] = [
      base,
      { ...base, minWallets: 3 },
      { ...base, minWallets: 10 },
      { ...base, minWallets: 11 },
      { ...base, sizeUsd: 12 },
      { ...base, sizeUsd: 11.99 },
      { ...base, sizeUsd: 5_000 },
      { ...base, sizeUsd: 5_001 },
      { ...base, leverage: 5 },
      { ...base, leverage: 6 },
      { ...base, leverage: 0 },
      { ...base, takeProfitPct: 0.3 },
      { ...base, takeProfitPct: 50.5 },
      { ...base, stopLossPct: 0.29 },
      { ...base, stopLossPct: 25 },
      { ...base, leverage: 4, stopLossPct: 20 },
      { ...base, leverage: 4, stopLossPct: 19.9 },
      { ...base, maxPerDay: 1 },
      { ...base, maxPerDay: 0 },
      { ...base, maxPerDay: 2.5 },
      { ...base, trigger: "listing", minWallets: 99 },
    ];
    for (const rule of cases) expect(ruleFormProblem(rule) === null, JSON.stringify(rule)).toBe(server(rule));
  });
});
