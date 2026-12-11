import type { ToolDomain } from "./ai-extension-registry";

const load = {
  payment: () => import("./ai-payment-server"),
  desk: () => import("./ai-desk-server"),
  library: () => import("./ai-library-extension-server"),
  admin: () => import("./ai-admin-extension-server"),
  assets: () => import("./ai-asset-extension-server"),
};
export function loadExtension(domain: ToolDomain) {
  return load[domain]();
}
