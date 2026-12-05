// Writes dist/imd-deployment.json after `vite build`: copies the implementation-derived ABI from
// docs/abi/, verifies its canonical keccak against the deployment handoff, then hashes every
// exported file (except the manifest itself). The site loads this file as its only runtime config.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256, toBytes } from "viem";

const web = fileURLToPath(new URL("..", import.meta.url));
const root = join(web, "..");
const dist = join(root, "dist");
const handoff = JSON.parse(readFileSync(join(web, "handoff/deployment.json"), "utf8"));
const network = JSON.parse(readFileSync(join(web, "handoff/network.json"), "utf8"));

// canonicalKeccak: keys sorted at every depth, no whitespace, array order kept.
export const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`
  : JSON.stringify(v);

mkdirSync(join(dist, "abi"), { recursive: true });
const contracts = handoff.contracts.map((c) => {
  const source = join(root, "docs/abi", `${c.name}.json`);
  const abi = JSON.parse(readFileSync(source, "utf8"));
  const hash = keccak256(toBytes(canonical(abi))).slice(2);
  if (hash !== c.abiHash.toLowerCase()) throw new Error(`${c.name}: ABI hash ${hash} does not match handoff ${c.abiHash}`);
  const abiPath = `abi/${c.name}.json`;
  copyFileSync(source, join(dist, abiPath));
  return { name: c.name, address: c.address, abiHash: c.abiHash, abiPath };
});

const files = [];
const walk = (dir) => { for (const name of readdirSync(dir)) { const p = join(dir, name); statSync(p).isDirectory() ? walk(p) : files.push(p); } };
walk(dist);
const assets = files
  .map((p) => relative(dist, p).split(sep).join("/"))
  .filter((p) => p !== "imd-deployment.json")
  .sort()
  .map((path) => {
    const bytes = readFileSync(join(dist, path));
    if (bytes.length > 8 * 1024 * 1024) throw new Error(`${path} exceeds 8 MiB`);
    return { path, sha256: createHash("sha256").update(bytes).digest("hex") };
  });
if (assets.length > 128) throw new Error(`${assets.length} assets exceeds 128`);

const manifest = {
  version: 1,
  launchId: handoff.launchId,
  chainId: handoff.chainId,
  sourceCommit: handoff.sourceCommit,
  attestationHash: handoff.attestationHash,
  contracts,
  assets,
  ...(handoff.poolKey ? { poolKey: handoff.poolKey } : {}),
  ...(network.network ? { network: network.network } : {}),
  ...(network.walletAddChain ? { walletAddChain: network.walletAddChain } : {}),
};
writeFileSync(join(dist, "imd-deployment.json"), `${JSON.stringify(manifest, null, 2)}\n`);
const total = files.reduce((n, p) => n + statSync(p).size, 0);
console.log(`imd-deployment.json: ${contracts.length} contract(s), ${assets.length} assets, ${(total / 1024).toFixed(0)} KiB exported`);
