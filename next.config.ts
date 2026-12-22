import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["docx", "exceljs", "pdf-lib", "@pdf-lib/fontkit", "pdfjs-dist", "@napi-rs/canvas", "@xmldom/xmldom", "jszip", "tesseract.js"],
  outputFileTracingIncludes: {
    "/contracts/*": ["./node_modules/tesseract.js/src/**/*", "./node_modules/tesseract.js-core/**/*", "./node_modules/@tesseract.js-data/vie/4.0.0_best_int/vie.traineddata.gz"],
    "/api/accounting/requests/*/document": ["./src/lib/templates/Mau-DNTT-*.docx"], "/*": ["./src/lib/shared/pdf-worker.cjs", "./src/lib/shared/word-edit-worker.cjs", "./node_modules/pdfjs-dist/**/*", "./node_modules/@napi-rs/canvas*/**/*", "./node_modules/@xmldom/xmldom/**/*", "./node_modules/jszip/**/*", "./src/lib/shared/sheet-worker.cjs", "./src/lib/shared/document-worker.cjs", "./node_modules/docx/**/*", "./node_modules/exceljs/**/*", "./node_modules/pdf-lib/**/*", "./node_modules/xlsx/**/*", "./node_modules/cfb/**/*", "./node_modules/codepage/**/*", "./node_modules/ssf/**/*", "./node_modules/wmf/**/*", "./node_modules/word/**/*", "./node_modules/frac/**/*", "./node_modules/adler-32/**/*", "./node_modules/crc-32/**/*"] },
  experimental: {
    serverActions: { bodySizeLimit: "12mb" },
    // Tránh vòng lặp tải lại tab đang mở khi khởi động lại Next.js 16.4.0 (vercel/next.js#100251).
    turbopackFileSystemCacheForDev: false,
  },
  // Local loopback address used to open the app from the IDE/browser.
  // Next dev blocks its HMR connection unless this hostname is explicitly allowed.
  allowedDevOrigins: ["127.0.2.2"],
  // Server Function arguments can contain passwords and other sensitive form data.
  // Keep development request logs, but do not print action arguments to the terminal.
  logging: {
    serverFunctions: false,
    incomingRequests: { ignore: [/^\/api\/office\//] },
  },
};

export default nextConfig;
