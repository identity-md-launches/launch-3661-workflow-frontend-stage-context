import { useEffect, useState } from "react";
import { useAccount, useChainId, useConnect, useDisconnect, useSwitchChain, type Connector } from "wagmi";
import { WALLET_ICONS } from "./wallet-icons";
import { OPEN_IN, isMobileBrowser } from "./open-in";
import { useDeployment } from "../context";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const svg = (s: string) => `data:image/svg+xml;utf8,${encodeURIComponent(s)}`;

/** The connect control and its sheet: the site's own type and colors, the network's structure. */
export function ConnectSheet({ open: forced, mobile: forcedMobile }: { open?: boolean; mobile?: boolean }) {
  const mobile = forcedMobile ?? isMobileBrowser();
  const { chain, manifest } = useDeployment();
  const { address, isConnected, chainId: walletChain } = useAccount();
  const configured = useChainId();
  const { connectors, connect, isPending, variables, error, reset } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching, error: switchError } = useSwitchChain();
  const [open, setOpen] = useState(forced ?? false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => { if (isConnected) setOpen(false); }, [isConnected]);
  useEffect(() => { if (!open) reset(); }, [open, reset]);

  const named = connectors.some((c) => c.type === "injected" && c.id !== "injected");
  const listed = [...connectors.filter((c) => c.type === "injected"), ...connectors.filter((c) => c.type !== "injected")]
    .filter((c) => !(c.id === "injected" && named));
  const label = (c: Connector) => (c.id === "injected" ? "Browser wallet" : c.id === "coinbaseWalletSDK" && mobile ? "Coinbase Smart Wallet" : c.name);
  const icon = (c: Connector) => c.icon ?? (WALLET_ICONS[c.id] ? svg(WALLET_ICONS[c.id]!) : svg(WALLET_ICONS.browser!));

  if (isConnected && address && walletChain !== configured) {
    const add = manifest.walletAddChain;
    return (
      <div className="wallet-wrong wallet-on">
        <button className="cta" disabled={switching} onClick={() => switchChain({
          chainId: chain.id,
          addEthereumChainParameter: add ? { chainName: add.chainName, nativeCurrency: add.nativeCurrency, rpcUrls: add.rpcUrls, blockExplorerUrls: add.blockExplorerUrls } : undefined,
        })}>{switching ? "Switching…" : `Switch to ${chain.name}`}</button>
        {switchError && <span className="note err" role="status">{switchError.message.split("\n")[0]}</span>}
      </div>
    );
  }
  if (isConnected && address) return <button className="cta ghost wallet-on" onClick={() => disconnect()}><span className="mono">{short(address)}</span> · Disconnect</button>;
  return (
    <>
      <button className="cta" onClick={() => setOpen(true)}>Connect</button>
      {open && (
        <div className="sheet-bg" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head"><h2 id="sheet-title">Connect a wallet</h2><button className="x" aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
            {mobile && OPEN_IN.map((w) => (
              <a key={w.id} className="row" href={w.href(location.href)}>
                <span className="ic"><img width={28} height={28} src={svg(WALLET_ICONS[w.id]!)} alt="" /></span>
                <span>Open in {w.name}</span>
              </a>
            ))}
            {listed.filter((c) => !mobile || c.type !== "injected").map((c) => (
              <button key={c.uid} className="row" onClick={() => connect({ connector: c })} disabled={isPending}>
                <span className="ic">{icon(c) ? <img width={28} height={28} src={icon(c)} alt="" /> : null}</span>
                <span>{label(c)}{isPending && variables?.connector === c ? " · opening…" : ""}</span>
              </button>
            ))}
            {error && <p className="note err" role="status">{/reject|denied/i.test(error.message) ? "Request declined in the wallet." : error.message.split("\n")[0]}</p>}
          </div>
        </div>
      )}
    </>
  );
}
