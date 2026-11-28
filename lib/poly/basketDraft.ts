"use client";

import { create } from "zustand";
import { BASKET_LIMITS, toggleLeg, type LegChoice } from "@/lib/poly/basketMath";

/* ---------------------------------------------------------------------------
   The basket being put together: outcomes picked in Poly scan, carried to
   Poly baskets with the name and stake typed for it, so switching tabs
   loses none of it. Client state only, never persisted; nothing is
   recorded until the person makes the basket.
--------------------------------------------------------------------------- */

export const DEFAULT_STAKE = "100";

interface BasketDraft {
  legs: LegChoice[];
  name: string;
  /** The stake field as typed, so a half-typed number is not rewritten under the cursor. */
  stakeText: string;
  toggle: (leg: LegChoice) => void;
  remove: (tokenId: string) => void;
  replace: (legs: LegChoice[]) => void;
  setName: (name: string) => void;
  setStakeText: (text: string) => void;
  clear: () => void;
}

export const useBasketDraft = create<BasketDraft>((set) => ({
  legs: [],
  name: "",
  stakeText: DEFAULT_STAKE,
  toggle: (leg) => set((state) => ({ legs: toggleLeg(state.legs, leg) })),
  remove: (tokenId) => set((state) => ({ legs: state.legs.filter((entry) => entry.tokenId !== tokenId) })),
  replace: (legs) => set({ legs: legs.slice(0, BASKET_LIMITS.maxLegs) }),
  setName: (name) => set({ name }),
  setStakeText: (stakeText) => set({ stakeText }),
  clear: () => set({ legs: [], name: "", stakeText: DEFAULT_STAKE }),
}));
