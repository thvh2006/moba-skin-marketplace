/**
 * Runs the project's real, compiled Solidity contracts inside the browser.
 * There is no network, wallet or server: @ethereumjs/evm executes the same bytecode Hardhat tests.
 */
import { createEVM, type EVM } from "@ethereumjs/evm";
import { createAddressFromString, hexToBytes, bytesToHex } from "@ethereumjs/util";
import { decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeDeployData, encodeFunctionData, keccak256, toHex, type Abi, type Hex } from "viem";
import compiled from "./contracts.json";

export type ContractName = keyof typeof compiled;
export type Actor = "admin" | "artist" | "verifier" | "publisher" | "gameTeam" | "fanA" | "fanB" | "buyerA" | "buyerB" | "buyerC" | "publisherTreasury" | "marketTreasury";
export type SimEvent = { contract: ContractName; name: string; args: Record<string, unknown> };

const names: Actor[] = ["admin", "artist", "verifier", "publisher", "gameTeam", "fanA", "fanB", "buyerA", "buyerB", "buyerC", "publisherTreasury", "marketTreasury"];
export const actors = Object.fromEntries(names.map((name, i) => [name, `0x${(0xa11ce000 + i + 1).toString(16).padStart(40, "0")}`])) as Record<Actor, Hex>;
export const label = (text: string): Hex => keccak256(toHex(text));

export class ContractRevert extends Error {
  constructor(public reason: string) { super(reason); }
}

export class Market {
  private evm!: EVM;
  address = {} as Record<ContractName, Hex>;
  now = 1_780_000_000;

  static async create(): Promise<Market> {
    const market = new Market();
    market.evm = await createEVM();
    await market.deployAll();
    return market;
  }

  private abi(name: ContractName): Abi { return compiled[name].abi as Abi; }
  private block() {
    return { header: { number: 1n, coinbase: createAddressFromString(actors.admin), timestamp: BigInt(this.now), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 30_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 0n } } as never;
  }

  private async deploy(name: ContractName, args: unknown[] = []) {
    const data = encodeDeployData({ abi: this.abi(name), bytecode: compiled[name].bytecode as Hex, args } as never);
    const result = await this.evm.runCall({ caller: createAddressFromString(actors.admin), data: hexToBytes(data), gasLimit: 30_000_000n, block: this.block() });
    if (result.execResult.exceptionError || !result.createdAddress) throw new Error(`Deploying ${name} failed: ${result.execResult.exceptionError?.error}`);
    this.address[name] = result.createdAddress.toString() as Hex;
  }

  private async deployAll() {
    const a = this.address;
    await this.deploy("MockVND");
    await this.deploy("AssetRegistry");
    await this.deploy("CommunityVoting", [a.AssetRegistry]);
    await this.send("admin", "AssetRegistry", "setCommunityVoting", [a.CommunityVoting]);
    await this.deploy("CompatibilityRegistry", [a.AssetRegistry]);
    await this.deploy("SkinEntitlement1155", [a.AssetRegistry, a.CompatibilityRegistry]);
    await this.deploy("PrimaryAuction", [a.AssetRegistry, a.CommunityVoting, a.CompatibilityRegistry, a.MockVND, a.SkinEntitlement1155, actors.publisherTreasury, actors.marketTreasury]);
    await this.deploy("SecondaryMarketplace", [a.AssetRegistry, a.MockVND, a.SkinEntitlement1155, actors.publisherTreasury, actors.marketTreasury]);
    const grant = async (contract: ContractName, role: string, to: Hex) => this.send("admin", contract, "grantRole", [await this.read(contract, role), to]);
    await grant("AssetRegistry", "ARTIST_ROLE", actors.artist);
    await grant("AssetRegistry", "VERIFIER_ROLE", actors.verifier);
    await grant("AssetRegistry", "PUBLISHER_ROLE", actors.publisher);
    await grant("CompatibilityRegistry", "PUBLISHER_ROLE", actors.publisher);
    await grant("CompatibilityRegistry", "GAME_DEVELOPER_ROLE", actors.gameTeam);
    await grant("PrimaryAuction", "PUBLISHER_ROLE", actors.publisher);
    await grant("CommunityVoting", "FAN_ROLE", actors.fanA);
    await grant("CommunityVoting", "FAN_ROLE", actors.fanB);
    await grant("SkinEntitlement1155", "MINTER_ROLE", a.PrimaryAuction);
    await this.send("admin", "SkinEntitlement1155", "setMarketplaceAuthorization", [a.SecondaryMarketplace, true]);
    for (const buyer of ["buyerA", "buyerB", "buyerC"] as const) await this.send("admin", "MockVND", "mint", [actors[buyer], 1000n]);
  }

  /** Failed calls roll back inside the EVM, exactly as a reverted transaction would. */
  async send(from: Actor, contract: ContractName, fn: string, args: unknown[] = []): Promise<SimEvent[]> {
    const data = encodeFunctionData({ abi: this.abi(contract), functionName: fn, args } as never);
    const result = await this.evm.runCall({ caller: createAddressFromString(actors[from]), to: createAddressFromString(this.address[contract]), data: hexToBytes(data), gasLimit: 30_000_000n, block: this.block() });
    const { exceptionError, returnValue, logs } = result.execResult;
    if (exceptionError) throw new ContractRevert(this.explain(bytesToHex(returnValue) as Hex, exceptionError.error));
    return (logs ?? []).flatMap(([address, topics, payload]) => {
      const at = bytesToHex(address).toLowerCase();
      const name = (Object.keys(this.address) as ContractName[]).find((key) => this.address[key].toLowerCase() === at);
      if (!name) return [];
      try {
        const log = decodeEventLog({ abi: this.abi(name), topics: topics.map((topic) => bytesToHex(topic)) as never, data: bytesToHex(payload) as Hex }) as unknown as { eventName: string; args: Record<string, unknown> };
        return [{ contract: name, name: log.eventName, args: log.args }];
      } catch { return []; }
    });
  }

  async read<T = unknown>(contract: ContractName, fn: string, args: unknown[] = []): Promise<T> {
    const data = encodeFunctionData({ abi: this.abi(contract), functionName: fn, args } as never);
    const result = await this.evm.runCall({ caller: createAddressFromString(actors.admin), to: createAddressFromString(this.address[contract]), data: hexToBytes(data), gasLimit: 30_000_000n, isStatic: true, block: this.block() });
    if (result.execResult.exceptionError) throw new ContractRevert(this.explain(bytesToHex(result.execResult.returnValue) as Hex, result.execResult.exceptionError.error));
    return decodeFunctionResult({ abi: this.abi(contract), functionName: fn, data: bytesToHex(result.execResult.returnValue) as Hex } as never) as T;
  }

  private explain(data: Hex, fallback: string): string {
    for (const name of Object.keys(compiled) as ContractName[]) {
      try {
        const error = decodeErrorResult({ abi: this.abi(name), data }) as { errorName: string; args?: readonly unknown[] };
        return error.errorName === "Error" ? String(error.args?.[0]) : `${error.errorName}(${(error.args ?? []).map((arg) => typeof arg === "string" && arg.length > 20 ? `${arg.slice(0, 6)}…` : String(arg)).join(", ")})`;
      } catch { /* try the next contract's errors */ }
    }
    return fallback;
  }
}
