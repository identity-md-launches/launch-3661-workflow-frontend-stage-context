import { createConfig, fallback, http } from "wagmi";
import { coinbaseWallet, injected } from "wagmi/connectors";
import type { Deployment } from "../deployment";

export const SITE_NAME = "Flash Loan Arbitrage";

/** wagmi built from imd-deployment.json: its one chain and its public RPCs, no relay, no project ID. */
export function walletConfig({ chain, manifest }: Deployment) {
  return createConfig({
    chains: [chain],
    // EIP-6963 discovery lists every installed extension under its own name.
    multiInjectedProviderDiscovery: true,
    connectors: [injected(), coinbaseWallet({ appName: SITE_NAME })],
    transports: { [chain.id]: fallback(manifest.network.rpcUrls.map((u) => http(u))) },
    pollingInterval: 4_000,
  });
}
