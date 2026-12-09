import { readFile } from "node:fs/promises";
import path from "node:path";

// Only static PDF.js browser resources. Document bytes use the authenticated attachment route.
const assetTypes: Record<string, string> = {
  mjs: "text/javascript", js: "text/javascript", wasm: "application/wasm", bcmap: "application/octet-stream",
  ttf: "font/ttf", pfb: "application/octet-stream", icc: "application/octet-stream",
};

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string[] }> }) {
  const { asset } = await params;
  const [group, name] = asset;
  if (asset.length !== 2 || !/^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(name) ||
      !(group === "build" && name === "pdf.worker.min.mjs" || ["wasm","cmaps","iccs","standard_fonts"].includes(group)))
    return new Response(null, { status: 404 });
  const extension = name.split(".").at(-1) ?? "";
  if (!Object.hasOwn(assetTypes, extension)) return new Response(null, { status: 404 });
  try {
    const bytes = await readFile(path.join(process.cwd(), "node_modules", "pdfjs-dist", group, name));
    return new Response(new Uint8Array(bytes), { headers: {
      "Content-Type": assetTypes[extension], "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response(null, { status: 404 }); }
}
