import { createContext, useContext } from "react";
import type { Deployment } from "./deployment";

export const DeploymentContext = createContext<Deployment | null>(null);
export const useDeployment = () => {
  const d = useContext(DeploymentContext);
  if (!d) throw new Error("Deployment not loaded");
  return d;
};
