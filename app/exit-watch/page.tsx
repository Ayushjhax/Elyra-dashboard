import type { Metadata } from "next";
import { Suspense } from "react";
import { DoorOpen } from "lucide-react";
import { ExitWatchView } from "@/components/exitWatch/ExitWatchView";
import { RouteDrawer } from "@/components/shell/RouteDrawer";
import { pageMetadata } from "@/lib/i18n/server";
import { msg } from "@/lib/i18n/translate";

/* ---------------------------------------------------------------------------
   Exit Watch — what it would cost to leave a Solana position now, at every
   size, held to CoinGecko's price — beside the chart like every other route.
   Not full-bleed: the chart stays the focus. The page lives in
   components/exitWatch; the rules in lib/exitWatch.
--------------------------------------------------------------------------- */

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("Exit Watch", "What it would cost to sell a Solana position into USDC now, at every size: Jupiter's quotes held to CoinGecko's price.");
}

export default function ExitWatchPage() {
  return (
    <RouteDrawer label={msg("Exit Watch")} icon={<DoorOpen size={28} strokeWidth={1.5} />} title={msg("Exit Watch")} subtitle={msg("What leaving would cost, at every size")}>
      <Suspense>
        <ExitWatchView />
      </Suspense>
    </RouteDrawer>
  );
}
