import { DOMParser } from "@xmldom/xmldom";

const namespace = "http://schemas.openxmlformats.org/package/2006/content-types";
const printSettingsType = "application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings";

export function isExcelPrintPart(name: string) {
  return /^xl\/printerSettings\/printerSettings[1-9]\d*\.bin$/.test(name);
}

// An XLSX can use a package-wide .bin default or an explicit type for each print part.
export function hasExcelPrintTypes(manifest: string, parts: string[]) {
  if (!manifest || /<!DOCTYPE|<!ENTITY/i.test(manifest)) return false;
  try {
    const root = new DOMParser({ onError() { throw Error(); } }).parseFromString(manifest, "application/xml").documentElement;
    if (!root || root.localName !== "Types" || root.namespaceURI !== namespace) return false;
    const types = Array.from(root.getElementsByTagNameNS(namespace, "*"));
    if (types.some(item => /vbaProject|macroEnabled|macrosheet|activeX|oleObject/i.test(item.getAttribute("ContentType") ?? ""))) return false;
    const defaults = types.filter(item => item.localName === "Default" && item.getAttribute("Extension")?.toLowerCase() === "bin");
    return parts.every(part => {
      const overrides = types.filter(item => item.localName === "Override" && item.getAttribute("PartName") === "/" + part);
      const declarations = overrides.length ? overrides : defaults;
      return declarations.length === 1 && declarations[0].getAttribute("ContentType") === printSettingsType;
    });
  } catch { return false; }
}
