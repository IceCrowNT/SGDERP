import * as payment from "./ai-payment";
import * as desk from "./ai-desk";
import * as library from "./ai-library-extension";
import * as admin from "./ai-admin-extension";
import * as assets from "./ai-asset-extension";

const domains = { payment, desk, library, admin, assets };
export type ToolDomain = keyof typeof domains;
export const extensionTools = Object.values(domains).flatMap((domain) => [...domain.tools]);
const owners = new Map(
  Object.entries(domains).flatMap(([key, domain]) =>
    domain.tools.map((tool) => [tool.name, key as ToolDomain] as const),
  ),
);
export function extensionOwner(name: string) {
  return owners.get(name);
}
export function extensionPolicy(owner: ToolDomain) {
  return domains[owner].canUse;
}
