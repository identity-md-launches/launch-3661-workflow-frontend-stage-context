import { defineChain, keccak256, toBytes, type Abi, type Address, type Chain } from "viem";

/** Shape of dist/imd-deployment.json, the one runtime source of chain, addresses and ABIs. */
export type DeploymentManifest = {
  version: 1;
  launchId: string;
  chainId: number;
  sourceCommit: string;
  attestationHash: string;
  contracts: { name: string; address: Address; abiHash: string; abiPath: string }[];
  assets: { path: string; sha256: string }[];
  network: {
    chainId: number;
    name: string;
    testnet: boolean;
    rpcUrls: string[];
    explorer: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
  };
  walletAddChain?: {
    chainId: string;
    chainName: string;
    rpcUrls: string[];
    nativeCurrency: { name: string; symbol: string; decimals: number };
    blockExplorerUrls: string[];
  };
};

export type Deployment = {
  manifest: DeploymentManifest;
  chain: Chain;
  executor: { address: Address; abi: Abi; abiHash: string };
};

/** Keys sorted at every depth, no whitespace: the handoff's canonicalKeccak input. */
export const canonical = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(canonical).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`
      : JSON.stringify(v);

export const abiHash = (abi: unknown) => keccak256(toBytes(canonical(abi))).slice(2);

// Multicall3, named in the approved workflow; the same address on every chain the workflow lists.
const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

export async function loadDeployment(base = "./"): Promise<Deployment> {
  const res = await fetch(`${base}imd-deployment.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`imd-deployment.json answered ${res.status}`);
  const manifest = (await res.json()) as DeploymentManifest;
  const entry = manifest.contracts.find((c) => c.name === "FlashLoanArbitrage");
  if (!entry) throw new Error("imd-deployment.json lists no FlashLoanArbitrage contract");
  if (/^[a-z]+:|^\/|\.\./i.test(entry.abiPath)) throw new Error("abiPath must be relative to the site");
  const abiRes = await fetch(`${base}${entry.abiPath}`);
  if (!abiRes.ok) throw new Error(`${entry.abiPath} answered ${abiRes.status}`);
  const abi = (await abiRes.json()) as Abi;
  const hash = abiHash(abi);
  if (hash !== entry.abiHash.toLowerCase()) throw new Error(`ABI hash ${hash.slice(0, 10)}… does not match the deployment (${entry.abiHash.slice(0, 10)}…)`);
  const n = manifest.network;
  if (n.chainId !== manifest.chainId) throw new Error("network.chainId disagrees with chainId");
  const chain = defineChain({
    id: n.chainId,
    name: n.name,
    nativeCurrency: n.nativeCurrency,
    rpcUrls: { default: { http: n.rpcUrls } },
    blockExplorers: { default: { name: "Explorer", url: n.explorer } },
    contracts: { multicall3: { address: MULTICALL3 } },
    testnet: n.testnet,
  });
  return { manifest, chain, executor: { address: entry.address, abi, abiHash: entry.abiHash } };
}
