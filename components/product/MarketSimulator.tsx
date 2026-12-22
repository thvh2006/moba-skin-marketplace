"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Market as MarketType, SimEvent } from "@/lib/sim/engine";
import type { Context, Snapshot } from "@/lib/sim/journey";

type Lib = typeof import("@/lib/sim/journey") & typeof import("@/lib/sim/engine");
type LogLine = { step: number; contract: string; name: string };

const readable = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/^./, (c) => c.toUpperCase());

const plainReason: Record<string, string> = {
  NotMarketReady: "the skin has not passed all seven gates.", UnauthorizedRole: "this wallet does not have that job.", VotingNotOpen: "the voting round is closed.",
  CreatorCannotBid: "artists cannot bid on their own work.", AuctionStillOpen: "the auction has not ended.", AlreadySettled: "this auction was already paid out.",
  DirectTransferDisabled: "skins only move through the official market.", AlreadyPurchased: "this listing is already sold.",
};
const why = (error: unknown) => { const raw = error instanceof Error ? error.message : "reverted"; const plain = plainReason[raw.split("(")[0]]; return plain ? `${plain} (${raw})` : raw; };

export function MarketSimulator() {
  const lib = useRef<Lib | null>(null);
  const market = useRef<MarketType | null>(null);
  const game = useRef({ buyerB: "Locked", buyerC: "Locked" });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [options, setOptions] = useState({ bidB: 150, resale: 200 });
  const [state, setState] = useState<Snapshot | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [blocked, setBlocked] = useState("");

  const start = useCallback(async () => {
    setReady(false); setAuto(false); setFailed("");
    try {
      if (!lib.current) lib.current = { ...(await import("@/lib/sim/engine")), ...(await import("@/lib/sim/journey")) };
      market.current = await lib.current.Market.create();
      game.current = { buyerB: "Locked", buyerC: "Locked" };
      setState(await lib.current.snapshot(market.current));
      setDone(0); setLog([]); setBlocked(""); setReady(true);
    } catch (error) { setFailed(error instanceof Error ? error.message : "The simulator could not start."); }
  }, []);
  useEffect(() => { void start(); }, [start]);

  const steps = lib.current?.steps ?? [];
  const step = steps[done];
  const last = steps[done - 1];

  const next = useCallback(async () => {
    const current = lib.current?.steps[done];
    if (!current || !market.current || !lib.current || busy) return;
    setBusy(true); setBlocked("");
    try {
      const events: SimEvent[] = await current.run({ market: market.current, options, game: game.current } satisfies Context);
      setState(await lib.current.snapshot(market.current));
      setLog((lines) => [...events.filter((e) => !["Transfer", "Approval", "TransferSingle"].includes(e.name)).map((e) => ({ step: done + 1, contract: e.contract, name: e.name })), ...lines]);
      setDone(done + 1);
    } catch (error) { setAuto(false); setBlocked(`The contract refused: ${why(error)}`); }
    setBusy(false);
  }, [busy, done, options]);

  useEffect(() => {
    if (!auto || busy) return;
    if (!step) { setAuto(false); return; }
    const timer = window.setTimeout(() => void next(), 1500);
    return () => window.clearTimeout(timer);
  }, [auto, busy, step, next]);

  async function cheat() {
    if (!last?.cheat || !market.current) return;
    setAuto(false);
    try {
      await market.current.send(last.cheat.from, last.cheat.contract, last.cheat.fn, last.cheat.args(options, market.current.now));
      setBlocked("The contract allowed it.");
    } catch (error) { setBlocked(`Blocked: ${why(error)}`); }
  }

  if (failed) return <section className="sim"><p className="inline-error">{failed}</p><button onClick={() => void start()}>Try again</button></section>;
  const field = step?.input;
  const value = field ? options[field.key] : 0;
  const invalid = Boolean(field && (!Number.isInteger(value) || value < field.min || value > field.max));

  return <section className="sim" aria-label="Marketplace simulator">
    <ol className="sim-track" aria-label="Progress">{steps.map((item, i) => <li key={item.title} className={i < done ? "done" : i === done ? "now" : ""}><span>{i + 1}</span><b>{item.title}</b></li>)}</ol>
    <div className="sim-main">
      <div className="sim-step" aria-live="polite">
        {!ready ? <p>Starting the contracts in your browser…</p> : step ? <>
          <p className="eyebrow">STEP {done + 1} OF {steps.length} · {step.phase.toUpperCase()}</p>
          <h2>{step.title}</h2>
          <p className="sim-who"><span>{step.who}</span><span className={`sim-where ${step.where === "Smart contract" ? "on" : ""}`}>{step.where === "Both" ? "Private file + smart contract" : step.where}</span></p>
          <p className="sim-plain">{step.plain}</p>
          <p className="sim-why"><b>Why it matters</b>{step.why}</p>
          {field && <label className="sim-field">{field.label}<input type="number" min={field.min} max={field.max} value={value} onChange={(event) => { setAuto(false); setOptions({ ...options, [field.key]: Math.trunc(Number(event.target.value)) }); }} /><small>{field.min} to {field.max} MockVND</small></label>}
        </> : <>
          <p className="eyebrow">JOURNEY COMPLETE</p>
          <h2>One skin, sold twice, everyone paid.</h2>
          <p className="sim-plain">You ran the project&apos;s seven contracts from first sketch to second owner. Every number on this page was read back from them.</p>
        </>}
        <div className="sim-actions">
          {step && <button onClick={() => void next()} disabled={!ready || busy || invalid}>{done === 0 ? "Start: submit the skin" : "Run this step"}</button>}
          {step && <button className="ghost" onClick={() => setAuto(!auto)} disabled={!ready || invalid} aria-pressed={auto}>{auto ? "Pause" : "Play all"}</button>}
          {done > 0 && <button className="ghost" onClick={() => void start()}>Start over</button>}
        </div>
        {last?.cheat && <div className="sim-cheat"><span>Test the rules</span><button className="ghost" onClick={() => void cheat()}>{last.cheat.ask}</button></div>}
        {blocked && <p className="sim-blocked" role="status">{blocked}</p>}
      </div>
      {state && <div className="sim-state">
        <div className="sim-card sim-gates"><h3>Seven gates before a sale</h3><ul>{state.gates.map((gate) => <li key={gate.label} className={gate.ok ? "ok" : ""}><i aria-hidden="true">{gate.ok ? "✓" : ""}</i>{gate.label}<span className="sr">{gate.ok ? " passed" : " not yet"}</span></li>)}</ul></div>
        <div className="sim-card"><h3>Who holds the money</h3><ul className="sim-money">{state.money.map((row) => <li key={row.who}><span>{row.who}</span><i style={{ width: `${Math.min(100, row.amount / 12)}%` }} aria-hidden="true" /><b>{row.amount}</b></li>)}<li className="held"><span>Held by contract</span><i style={{ width: `${Math.min(100, state.held / 12)}%` }} aria-hidden="true" /><b>{state.held}</b></li></ul></div>
        <div className="sim-card sim-skin"><h3>The skin</h3><dl><div><dt>Owner</dt><dd>{state.owner}</dd></div><div><dt>Buyer B in game</dt><dd>{game.current.buyerB}</dd></div><div><dt>Buyer C in game</dt><dd>{game.current.buyerC}</dd></div></dl></div>
        <div className="sim-card sim-log"><h3>What the ledger recorded</h3>{log.length ? <ol>{log.map((line, i) => <li key={`${log.length - i}`}><span>{line.step}</span><b>{readable(line.name)}</b><small>{line.contract}</small></li>)}</ol> : <p>Nothing yet. Run the first step.</p>}</div>
      </div>}
    </div>
  </section>;
}
