# MOBA Skin Marketplace

A portfolio-grade prototype for a **publisher-authorised marketplace for community-created MOBA skin concepts**. It models the full product journey from concept submission and approval to community voting, primary auction, limited usage entitlement, mock game activation, authorised resale, and royalty settlement.

The project explores a practical question: how can a marketplace make creative participation, publisher control, buyer rights, and revenue sharing verifiable without pretending that a token transfers ownership of the underlying game IP?

**Live site:** https://thvh2006.github.io/moba-skin-marketplace/
**Run the whole journey, no wallet:** https://thvh2006.github.io/moba-skin-marketplace/demo/

A three-person university project. Phan Minh Hoang Nhat was technical lead (architecture, smart contracts, integration, interface); two teammates built the off-chain services and the test and evidence tooling.

## Try it in your browser

The `/demo` page executes the seven compiled contracts inside the page with [`@ethereumjs/evm`](https://github.com/ethereumjs/ethereumjs-monorepo). Fourteen steps take one skin from submission to resale. After most steps you can try to break a rule and read the contract's own refusal. Every balance, gate and owner on the page is read back from the contracts.

What is simulated there: private files are represented by their hashes, and the two game-server steps (activate and revoke access) are plain state changes. MockVND is play money.

| Where | Code |
|---|---|
| Contract runner | `lib/sim/engine.ts` |
| The fourteen steps and rule tests | `lib/sim/journey.ts` |
| Page | `components/product/MarketSimulator.tsx` |
| Compiled contracts | `lib/sim/contracts.json`, copied from `hardhat compile` output |

The seven contracts are also deployed on the Sepolia test network (`deployments/sepolia.json`). Uploads, private game accounts and the live indexer need the Node backend, which is not hosted.

## Product overview

Independent creators submit original skin concepts while the game publisher retains all pre-existing character and game intellectual property. Concepts must pass human verification, publisher eligibility, community voting, commercial agreement, and technical approval before they can enter the market.

Buyers receive a limited, publisher-authorised usage entitlement. The entitlement is not copyright, ownership of the game, or a universal right to use the skin elsewhere.

```text
Submit → Verify → Publisher approval → Community vote → Agreement
→ Production approval → Market-ready gate → Primary auction
→ Escrow / refund / settlement → Entitlement mint → Game activation
→ Authorised resale → Royalty split → Access transfer
```

## What the prototype demonstrates

- **Governed asset onboarding:** every design follows explicit approval states instead of relying on a frontend-only eligibility flag.
- **Community signal with publisher control:** voting can select a concept, but cannot bypass legal and technical approval gates.
- **Primary-market settlement:** reserve-based MockVND auctions, escrow, outbid refunds, settlement, and revenue allocation.
- **Limited digital entitlements:** ERC-1155 records a usage entitlement without claiming transfer of game IP or copyright.
- **Authorised secondary trading:** resale validates ownership, transferability, suspension state, and royalty rules.
- **Revenue participation:** configurable primary and resale splits for creator, publisher, marketplace, and seller.
- **Game-access lifecycle:** mock activation and revocation follow entitlement ownership while preserving confirmed on-chain state.
- **Auditability:** contract events and lifecycle transitions provide evidence for operational review.

## Decision architecture

The prototype deliberately separates authoritative on-chain state from detailed off-chain records.

| Layer | Responsibilities |
|---|---|
| On-chain | Roles, approval hashes, voting results, auction rules, escrow, settlement, entitlement supply, transfers, royalties, and immutable events |
| Off-chain | Identity/KYC details, source files, provenance evidence, risk screening, production assets, QA records, wallet-to-game mapping, delivery retries, search, and presentation |
| Product UI | Marketplace journey, gate visibility, transaction state, errors, and user actions; never the authority for market eligibility |

The market-ready condition is enforced through registries:

```text
verified
AND publisherEligible
AND votingWinner
AND agreementRecorded
AND technicallyApproved
AND maxSupply > 0
AND suspended == false
```

## Smart-contract system

| Contract | Product responsibility |
|---|---|
| `MockVND` | Local ERC-20-compatible currency used only for the prototype |
| `AssetRegistry` | Design submission, verification, publisher approval, agreement, and production state |
| `CommunityVoting` | Voting windows, vote accounting, and winner finalisation |
| `CompatibilityRegistry` | Technical compatibility and production approval |
| `SkinEntitlement1155` | Supply-capped usage entitlements and controlled transfers |
| `PrimaryAuction` | Reserve auction, escrow, pull refunds, settlement, and primary revenue split |
| `SecondaryMarketplace` | Authorised resale, ownership transfer, and resale royalty split |

## Validation evidence

The contract suite exercises individual behaviour, failure paths, and the complete cross-contract marketplace journey.

| Evidence | Result |
|---|---:|
| Contract and integration tests | **58 passing** |
| Statement coverage | **98.51%** |
| Branch coverage | **76.41%** |
| Function coverage | **100%** |
| Line coverage | **96.49%** |

Coverage includes role enforcement, invalid lifecycle transitions, suspension, supply caps, auction timing and reserve rules, escrow and refunds, listing cancellation, allowance and balance failures, entitlement transfer, royalty settlement, and mock game-access handover. See the [contract verification report](docs/N2.8-contract-verification-report.md).

## Reference scenario

- One approved concept with a maximum supply of one.
- Reserve price of 100 MockVND.
- Buyer A bids 120; Buyer B bids 150 and wins.
- Primary split: creator 80%, publisher 10%, marketplace 10%.
- Buyer A withdraws the outbid refund.
- Buyer B receives the entitlement and active mock game access.
- Buyer B resells for 200 MockVND to Buyer C.
- Resale split: seller 90%, creator 5%, publisher 3%, marketplace 2%.
- Buyer B access is revoked and Buyer C access becomes active.

## Technology

- Next.js 15, React 19, and TypeScript
- Solidity, Hardhat, and OpenZeppelin Contracts
- Viem and Wagmi for blockchain integration
- React Query for asynchronous product state
- Local Hardhat network, deterministic mock data, MockVND, and a mock game backend

## Repository map

```text
app/          Next.js product surface and API boundary
components/   reusable UI and technical evidence components
contracts/    marketplace registries, auction, entitlement, and resale logic
data/         deterministic prototype fixtures
docs/         architecture, interfaces, verification evidence, and scope decisions
lib/          blockchain, server, evidence, and mock-game adapters
scripts/      foundation and demo automation
test/         behavioural, regression, and cross-contract integration tests
types/        shared product and evidence contracts
```

## Run locally

Requirements: Node.js 20 or newer and npm.

```bash
npm install
cp .env.example .env.local
npm run check:m0
npm run typecheck
npm run compile:contracts
npm run test:contracts
npm run dev
```

Open `http://localhost:3000`. To run a persistent local chain separately:

```bash
npm run chain
```

Never reuse a Hardhat local private key on a public network or real wallet.

## Scope and claims boundary

This is a product and smart-contract prototype, not a live marketplace.

- Mocked: AI-assisted similarity/IP screening, KYC, file storage, detailed 3D production, wallet-to-game mapping, and game delivery.
- Not included: real-money payments, mainnet deployment, real Riot/Garena APIs, a legal ownership determination system, or production game assets.
- `MockVND` has no monetary value and is not connected to a payment gateway.
- The project is not affiliated with or endorsed by Riot Games, Garena, or another MOBA publisher.
- A production launch would require publisher licensing, legal review, security audits, identity controls, consumer-protection design, and live operational integration.
