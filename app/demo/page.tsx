import { MarketSimulator } from "@/components/product/MarketSimulator";
import { FullJourneyDashboard } from "@/components/ui/FullJourneyDashboard";
import { KatIntegrationDashboard } from "@/components/ui/KatIntegrationDashboard";

const hasBackend = process.env.NEXT_PUBLIC_STATIC_HOSTING !== "true";

export default function DemoPage() {
  return <main className="product-main">
    <header className="product-heading"><div><p className="eyebrow">NO WALLET NEEDED</p><h1>Run the whole market yourself</h1><p>Take one skin from sketch to sale to resale. The seven Solidity contracts of this project run inside your browser, with play money.</p></div></header>
    <MarketSimulator />
    {hasBackend && <><FullJourneyDashboard /><KatIntegrationDashboard /></>}
  </main>;
}
