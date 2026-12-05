import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { loadDeployment } from "./deployment";
import { walletConfig } from "./wallet/config";
import { DeploymentContext } from "./context";
import { App } from "./App";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 2 } } });

loadDeployment()
  .then((deployment) => {
    const config = walletConfig(deployment);
    root.render(
      <StrictMode>
        <DeploymentContext.Provider value={deployment}>
          <WagmiProvider config={config}>
            <QueryClientProvider client={queryClient}>
              <App />
            </QueryClientProvider>
          </WagmiProvider>
        </DeploymentContext.Provider>
      </StrictMode>,
    );
  })
  .catch((e: Error) => {
    root.render(
      <main className="fatal">
        <h1>The deployment could not be loaded</h1>
        <p>{e.message}. Transactions stay off until imd-deployment.json and its ABI load and match.</p>
      </main>,
    );
  });
