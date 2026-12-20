// Giữ đường dẫn cũ cho tài nguyên tĩnh PDF.js. Mỗi phân hệ tự cấp URL tệp có kiểm tra quyền.
const assets = "/api/accounting/pdf-viewer/";

export function openPdfDocument(lib: typeof import("pdfjs-dist"), source: string | Uint8Array) {
  lib.GlobalWorkerOptions.workerSrc = assets + "build/pdf.worker.min.mjs?v=" + lib.version;
  return lib.getDocument({
    ...(typeof source === "string" ? { url: source } : { data: source }),
    cMapUrl: assets + "cmaps/", cMapPacked: true,
    standardFontDataUrl: assets + "standard_fonts/", wasmUrl: assets + "wasm/", iccUrl: assets + "iccs/",
  });
}
