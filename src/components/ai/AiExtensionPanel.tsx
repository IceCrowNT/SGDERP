"use client";
import dynamic from "next/dynamic";
import type { ExtensionPanelProps } from "@/lib/ai-extension";

const panels = {
  payment: dynamic(() => import("./AiPaymentExtension")),
  desk: dynamic(() => import("./AiDeskExtension")),
  library: dynamic(() => import("./AiLibraryExtension")),
  admin: dynamic(() => import("./AiAdminExtension")),
  assets: dynamic(() => import("./AiAssetExtension")),
};
export function AiExtensionPanel(props: ExtensionPanelProps) {
  const Panel = panels[props.card.domain];
  return <Panel {...props} />;
}
