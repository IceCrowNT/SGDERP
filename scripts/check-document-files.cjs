// Read-only reconciliation. Soft-deleted documents still own their files.
const { loadEnvConfig } = require("@next/env");
const { PrismaClient } = require("@prisma/client");
const { readdir } = require("node:fs/promises");
const path = require("node:path");
loadEnvConfig(process.cwd());
const db = new PrismaClient();
async function check() {
  const directory = path.resolve(process.env.DOCUMENT_STORAGE_DIR || "var/documents");
  const rows = await db.tai_lieu.findMany({ select: { id: true, khoa_luu_tru: true } });
  const versions = await db.phien_ban_tai_lieu.findMany({ select: { tai_lieu_id: true, khoa_luu_tru: true } });
  const entries = [...rows, ...versions.map(v => ({id: v.tai_lieu_id, khoa_luu_tru: v.khoa_luu_tru}))];
  const keys = new Set(entries.map(row => row.khoa_luu_tru));
  const stored = await readdir(directory).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const files = new Set(stored);
  const missing = entries.filter(row => !files.has(row.khoa_luu_tru)).map(row => row.id);
  const unreferenced = stored.filter(key => !keys.has(key));
  console.log(JSON.stringify({ documents: rows.length, versions: versions.length, missing, unreferenced }, null, 2));
  if (missing.length || unreferenced.length) process.exitCode = 1;
}
check().catch(() => { console.error("Không thể đối soát thư viện."); process.exitCode = 1; }).finally(() => db.$disconnect());
