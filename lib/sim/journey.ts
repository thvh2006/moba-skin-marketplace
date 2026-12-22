import { actors, label, type Actor, type ContractName, type Market, type SimEvent } from "./engine";

export type Game = { buyerB: string; buyerC: string };
export type Options = { bidB: number; resale: number };
export type Context = { market: Market; options: Options; game: Game };
type Cheat = { ask: string; from: Actor; contract: ContractName; fn: string; args: (o: Options, now: number) => unknown[] };
export type Step = {
  phase: "Create" | "Select" | "Produce" | "Sell" | "Play" | "Resell";
  who: string; title: string; plain: string; why: string;
  where: "Smart contract" | "Off-chain service" | "Both";
  input?: { key: keyof Options; label: string; min: number; max: number };
  cheat?: Cheat;
  run: (c: Context) => Promise<SimEvent[]>;
};

const openAuctionEarly: Cheat = { ask: "Try to open the auction now, skipping the checks", from: "publisher", contract: "PrimaryAuction", fn: "createAuction", args: (_, now) => [1n, 100n, 10n, BigInt(now), BigInt(now + 60)] };

export const steps: Step[] = [
  { phase: "Create", who: "Artist", where: "Both", title: "Submit a skin concept",
    plain: "The artist hands in the artwork. The file stays private; only its fingerprint (a hash) goes on the ledger.",
    why: "If anyone changes the file later, the fingerprint no longer matches.", cheat: openAuctionEarly,
    run: ({ market }) => market.send("artist", "AssetRegistry", "submitDesign", ["ipfs://verdant-sentinel", label("artwork"), label("ai-disclosure"), label("provenance")]) },
  { phase: "Create", who: "Reviewer", where: "Both", title: "A person checks originality",
    plain: "A reviewer reads the evidence and signs the decision. The report's fingerprint is stored.",
    why: "Code cannot judge originality, so the contract records who did.",
    cheat: { ask: "Let the artist approve their own work", from: "artist", contract: "AssetRegistry", fn: "verifyDesign", args: () => [1n, label("self-review")] },
    run: ({ market }) => market.send("verifier", "AssetRegistry", "verifyDesign", [1n, label("review-report")]) },
  { phase: "Create", who: "Publisher", where: "Smart contract", title: "The game publisher says yes",
    plain: "The publisher owns the game, so nothing moves without its approval.", why: "Fans can choose a skin, but they cannot force it into the game.",
    run: ({ market }) => market.send("publisher", "AssetRegistry", "approveConceptEligibility", [1n, label("publisher-review")]) },
  { phase: "Select", who: "Two fans", where: "Smart contract", title: "Fans vote",
    plain: "A voting round opens and two fans vote. When time is up, the winner is locked in.", why: "One wallet, one vote. The count is public.",
    cheat: { ask: "Vote after the round has closed", from: "fanA", contract: "CommunityVoting", fn: "vote", args: () => [1n, 1n] },
    run: async ({ market }) => {
      const t = market.now;
      const events = await market.send("admin", "CommunityVoting", "openVoting", [1n, [1n], BigInt(t + 1), BigInt(t + 60)]);
      market.now = t + 2;
      events.push(...await market.send("fanA", "CommunityVoting", "vote", [1n, 1n]), ...await market.send("fanB", "CommunityVoting", "vote", [1n, 1n]));
      market.now = t + 61;
      events.push(...await market.send("admin", "CommunityVoting", "finalizeVoting", [1n]));
      return events;
    } },
  { phase: "Produce", who: "Publisher and artist", where: "Both", title: "Agree the split",
    plain: "80% of the first sale goes to the artist, plus 5% of every resale. The contract stores the numbers.", why: "Nobody can change the split after the sale.", cheat: openAuctionEarly,
    run: ({ market }) => market.send("publisher", "AssetRegistry", "recordAgreement", [1n, label("agreement"), 8000, 500]) },
  { phase: "Produce", who: "Game team", where: "Both", title: "Build it and test it",
    plain: "The studio makes the 3D skin, the game team approves it and caps it at one copy.", why: "This is the seventh and last gate. Now the skin may be sold.",
    run: async ({ market }) => [
      ...await market.send("publisher", "CompatibilityRegistry", "submitProduction", [1n, label("production-v1"), label("compatibility-v1"), "1"]),
      ...await market.send("gameTeam", "CompatibilityRegistry", "approveCompatibility", [1n, label("approved-game"), 1n])] },
  { phase: "Sell", who: "Publisher", where: "Smart contract", title: "Open the auction",
    plain: "Bidding starts at 100 MockVND, a play currency. Each new bid must beat the last by 10.", why: "The contract rechecks all seven gates before it opens.",
    run: async ({ market }) => { const t = market.now; const e = await market.send("publisher", "PrimaryAuction", "createAuction", [1n, 100n, 10n, BigInt(t), BigInt(t + 600)]); market.now = t + 5; return e; } },
  { phase: "Sell", who: "Buyer A", where: "Smart contract", title: "First bid: 120",
    plain: "Buyer A bids 120. The money leaves their wallet and waits inside the contract.", why: "Holding the money first means a winner cannot back out.",
    cheat: { ask: "Let the artist bid on their own skin", from: "artist", contract: "PrimaryAuction", fn: "placeBid", args: () => [1n, 500n] },
    run: async ({ market }) => [...await market.send("buyerA", "MockVND", "approve", [market.address.PrimaryAuction, 120n]), ...await market.send("buyerA", "PrimaryAuction", "placeBid", [1n, 120n])] },
  { phase: "Sell", who: "Buyer B", where: "Smart contract", title: "Buyer B outbids, A gets a refund",
    plain: "Pick Buyer B's bid. Buyer A is outbid and withdraws the full 120.", why: "Buyers collect their own refund, so one broken wallet cannot block the sale.",
    input: { key: "bidB", label: "Buyer B bids", min: 130, max: 1000 },
    cheat: { ask: "Close the auction before time is up", from: "admin", contract: "PrimaryAuction", fn: "settle", args: () => [1n] },
    run: async ({ market, options }) => { const bid = BigInt(options.bidB); return [
      ...await market.send("buyerB", "MockVND", "approve", [market.address.PrimaryAuction, bid]),
      ...await market.send("buyerB", "PrimaryAuction", "placeBid", [1n, bid]),
      ...await market.send("buyerA", "PrimaryAuction", "withdrawRefund", [1n])]; } },
  { phase: "Sell", who: "The contract", where: "Smart contract", title: "Settle: money splits, skin is issued",
    plain: "Time is up. The payment splits 80 / 10 / 10 and Buyer B receives the only copy.", why: "Payment and delivery happen together, or not at all.",
    cheat: { ask: "Settle the same auction twice", from: "admin", contract: "PrimaryAuction", fn: "settle", args: () => [1n] },
    run: async ({ market }) => { market.now += 700; return [
      ...await market.send("admin", "PrimaryAuction", "settle", [1n]),
      ...await market.send("artist", "PrimaryAuction", "withdrawProceeds"),
      ...await market.send("publisherTreasury", "PrimaryAuction", "withdrawProceeds"),
      ...await market.send("marketTreasury", "PrimaryAuction", "withdrawProceeds")]; } },
  { phase: "Play", who: "Game server", where: "Off-chain service", title: "The skin turns on in the game",
    plain: "The game server sees the sale and unlocks the skin on Buyer B's account.", why: "The ledger knows who owns it. Only the game can switch it on. This step is simulated here.",
    run: async ({ game }) => { game.buyerB = "Active"; return []; } },
  { phase: "Resell", who: "Buyer B", where: "Smart contract", title: "Buyer B lists it for resale",
    plain: "Pick a price. The skin stays with Buyer B until someone pays.", why: "Selling is only possible through the official market, so royalties cannot be skipped.",
    input: { key: "resale", label: "Resale price", min: 50, max: 1000 },
    cheat: { ask: "Send the skin straight to Buyer C, no royalty", from: "buyerB", contract: "SkinEntitlement1155", fn: "safeTransferFrom", args: () => [actors.buyerB, actors.buyerC, 1n, 1n, "0x"] },
    run: ({ market, options }) => market.send("buyerB", "SecondaryMarketplace", "listForResale", [1n, 1n, BigInt(options.resale)]) },
  { phase: "Resell", who: "Buyer C", where: "Smart contract", title: "Buyer C buys, royalties are paid",
    plain: "One transaction moves the money and the skin: 90% seller, 5% artist, 3% publisher, 2% market.", why: "The artist earns again, without asking.",
    cheat: { ask: "Buy the same listing again", from: "buyerA", contract: "SecondaryMarketplace", fn: "buyResale", args: () => [1n] },
    run: async ({ market, options }) => {
      const events = [...await market.send("buyerC", "MockVND", "approve", [market.address.SecondaryMarketplace, BigInt(options.resale)]), ...await market.send("buyerC", "SecondaryMarketplace", "buyResale", [1n])];
      for (const who of ["buyerB", "artist", "publisherTreasury", "marketTreasury"] as const) events.push(...await market.send(who, "SecondaryMarketplace", "withdrawProceeds"));
      return events;
    } },
  { phase: "Play", who: "Game server", where: "Off-chain service", title: "Access follows the owner",
    plain: "The game removes the skin from Buyer B and unlocks it for Buyer C.", why: "If the game is down, the unlock waits and retries. This step is simulated here.",
    run: async ({ game }) => { game.buyerB = "Removed"; game.buyerC = "Active"; return []; } },
];

export type Snapshot = { gates: { label: string; ok: boolean }[]; money: { who: string; amount: number }[]; held: number; owner: string };

const wallets: [string, Actor][] = [["Artist", "artist"], ["Publisher", "publisherTreasury"], ["Marketplace", "marketTreasury"], ["Buyer A", "buyerA"], ["Buyer B", "buyerB"], ["Buyer C", "buyerC"]];

/** Everything on screen is read back from the contracts, never tracked separately. */
export async function snapshot(market: Market): Promise<Snapshot> {
  const yes = async (contract: ContractName, fn: string) => { try { return Boolean(await market.read(contract, fn, [1n])); } catch { return false; } };
  const supply = async () => { try { return (await market.read<bigint>("CompatibilityRegistry", "getMaxSupply", [1n])) > 0n; } catch { return false; } };
  const submitted = await (async () => { try { await market.read("AssetRegistry", "getDesign", [1n]); return true; } catch { return false; } })();
  const gates = [
    { label: "Originality checked", ok: await yes("AssetRegistry", "isVerified") },
    { label: "Publisher approved", ok: await yes("AssetRegistry", "isPublisherEligible") },
    { label: "Won the fan vote", ok: await yes("CommunityVoting", "isVotingWinner") },
    { label: "Split agreed", ok: await yes("AssetRegistry", "hasAgreement") },
    { label: "Game team approved", ok: await yes("CompatibilityRegistry", "isTechnicallyApproved") },
    { label: "Number of copies set", ok: await supply() },
    { label: "Not suspended", ok: submitted && !(await yes("AssetRegistry", "isSuspended")) },
  ];
  // One call at a time: the EVM keeps a single journal, so reads must not overlap.
  const money: Snapshot["money"] = [];
  for (const [who, actor] of wallets) money.push({ who, amount: Number(await market.read<bigint>("MockVND", "balanceOf", [actors[actor]])) });
  const held = Number(await market.read<bigint>("MockVND", "balanceOf", [market.address.PrimaryAuction])) + Number(await market.read<bigint>("MockVND", "balanceOf", [market.address.SecondaryMarketplace]));
  let owner = "Not issued yet";
  for (const [who, actor] of wallets) if (await market.read<bigint>("SkinEntitlement1155", "balanceOf", [actors[actor], 1n]) > 0n) owner = who;
  return { gates, money, held, owner };
}
