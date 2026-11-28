import { LIMITS } from "@/lib/autotrade/rules";
import { AUTOBUY_LIMITS, type Trigger } from "@/lib/scout/autobuy";

/* ---------------------------------------------------------------------------
   The auto-buy form's own check, before anything is sent.

   The same bounds as `validateRule` (lib/scout/autobuy.ts), which the server
   applies to every rule whoever sends it; this only says which field is out
   and why while the person is still typing, so "Create rule" is enabled
   exactly when the server would accept the numbers. It answers with a field
   and a kind rather than a sentence, so the page words it in the reader's
   language. lib/scout/forms.test.ts holds the two to the same verdicts.

   Pure.
--------------------------------------------------------------------------- */

export type RuleField = "minWallets" | "sizeUsd" | "leverage" | "takeProfitPct" | "stopLossPct" | "maxPerDay";

export type RuleProblem = { field: RuleField; kind: "range" } | { field: "stopLossPct"; kind: "liquidation" };

export interface RuleNumbers {
  trigger: Trigger;
  minWallets: number;
  sizeUsd: number;
  leverage: number;
  takeProfitPct: number;
  stopLossPct: number;
  maxPerDay: number;
}

const within = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;
const whole = (value: number, min: number, max: number) => within(value, min, max) && Number.isInteger(value);

/** The first field the server would refuse, in the order it checks them, or null. */
export function ruleFormProblem(rule: RuleNumbers): RuleProblem | null {
  if (rule.trigger === "smart_money" && !whole(rule.minWallets, AUTOBUY_LIMITS.minWallets, AUTOBUY_LIMITS.maxWallets)) {
    return { field: "minWallets", kind: "range" };
  }
  if (!within(rule.sizeUsd, LIMITS.minSizeUsd, LIMITS.maxSizeUsd)) return { field: "sizeUsd", kind: "range" };
  if (!whole(rule.leverage, 1, LIMITS.maxLeverage)) return { field: "leverage", kind: "range" };
  if (!within(rule.takeProfitPct, LIMITS.minTakeProfitPct, LIMITS.maxTakeProfitPct)) return { field: "takeProfitPct", kind: "range" };
  if (!within(rule.stopLossPct, LIMITS.minStopLossPct, LIMITS.maxStopLossPct)) return { field: "stopLossPct", kind: "range" };
  if (rule.stopLossPct * rule.leverage >= 80) return { field: "stopLossPct", kind: "liquidation" };
  if (!whole(rule.maxPerDay, 1, AUTOBUY_LIMITS.maxPerDay)) return { field: "maxPerDay", kind: "range" };
  return null;
}
