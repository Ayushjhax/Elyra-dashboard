import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "@/lib/test/supabase-fake";

/* Notification preferences around migration 0039: the Exit Watch flag
   reads and saves like every other, and a database that does not have its
   column yet keeps every other preference working rather than turning them
   all off. */

const state = vi.hoisted(() => ({ db: null as unknown as import("@/lib/test/supabase-fake").FakeSupabase }));
vi.mock("@/lib/supabase/server", () => ({ serviceClient: () => state.db }));

import { NOTIFICATIONS_OFF, notificationPreferences, parsePreferencesPatch, savePreferences } from "@/lib/notifications/preferences";

const BEFORE_0039 =
  "price_alerts, liquidation_alerts, large_moves, daily_summary, daily_summary_minute, timezone, move_threshold_pct, prediction_alerts, prediction_order_updates, prediction_resolution_alerts, prediction_move_threshold_points";

const ROW = {
  user_id: "user-a",
  price_alerts: true,
  liquidation_alerts: false,
  large_moves: true,
  daily_summary: false,
  daily_summary_minute: 540,
  timezone: "UTC",
  move_threshold_pct: 5,
  prediction_alerts: false,
  prediction_order_updates: false,
  prediction_resolution_alerts: false,
  prediction_move_threshold_points: 10,
};

beforeEach(() => {
  state.db = new FakeSupabase();
});

describe("Exit Watch alerts preference", () => {
  it("reads and saves like every other flag, and is off until turned on", async () => {
    state.db.seed("telegram_notification_preferences", [{ ...ROW }]);
    expect(await notificationPreferences("user-a")).toMatchObject({ priceAlerts: true, exitWatchAlerts: false });
    expect(parsePreferencesPatch({ exitWatchAlerts: true })).toEqual({ patch: { exitWatchAlerts: true } });
    expect(await savePreferences("user-a", { exitWatchAlerts: true })).toBe(true);
    expect(await notificationPreferences("user-a")).toMatchObject({ priceAlerts: true, largeMoves: true, exitWatchAlerts: true });
  });

  it("before 0039, keeps every other preference and reads the flag as off", async () => {
    state.db.seed("telegram_notification_preferences", [{ ...ROW }]);
    state.db.failRead("telegram_notification_preferences", `${BEFORE_0039}, exit_watch_alerts`, { message: "column does not exist", code: "42703" });
    expect(await notificationPreferences("user-a")).toMatchObject({ priceAlerts: true, largeMoves: true, exitWatchAlerts: false });
  });

  it("still turns everything off on any other failed read", async () => {
    state.db.failRead("telegram_notification_preferences", `${BEFORE_0039}, exit_watch_alerts`, { message: "connection reset" });
    expect(await notificationPreferences("user-a")).toEqual(NOTIFICATIONS_OFF);
  });
});
