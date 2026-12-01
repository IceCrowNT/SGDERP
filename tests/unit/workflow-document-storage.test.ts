import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  getWorkflowOutputTemplate, getWorkflowPdfPreview, hasWorkflowOutput, installWorkflowOutputTemplate, readWorkflowOutput,
  readWorkflowOutputTemplate, storeWorkflowOutput,
} from "../../src/lib/workflow-document-storage";

test("workflow forms and outputs publish once under concurrent writes and stay within each company", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "workflow-docs-"));
  const previous = process.env.WORKFLOW_DOCUMENT_STORAGE_DIR;
  process.env.WORKFLOW_DOCUMENT_STORAGE_DIR = directory;
  try {
    const bytes = Buffer.from("a document");
    const source = {
      companyId: 2, sourceId: 9, sourceVersionId: null, size: bytes.length,
      fileName: "sample.docx", sha256: createHash("sha256").update(bytes).digest("hex"),
    };
    assert.equal(await getWorkflowOutputTemplate(2), null);
    await assert.rejects(installWorkflowOutputTemplate(source, Buffer.from("different")), /không khớp/);
    const forms = await Promise.all(Array.from({ length: 12 }, () => installWorkflowOutputTemplate(source, bytes)));
    assert.equal(new Set(forms.map(form => form.copiedAt)).size, 1);
    assert.deepEqual(await readWorkflowOutputTemplate(2), bytes);
    await assert.rejects(installWorkflowOutputTemplate({ ...source, sourceId: 10 }, bytes), /khác/);
    assert.equal(await readWorkflowOutputTemplate(3), null);
    assert.equal(await hasWorkflowOutput(2, 627), false);
    const writes = await Promise.all(Array.from({ length: 12 }, (_, i) =>
      storeWorkflowOutput(2, 627, Buffer.from("phiếu " + i))));
    assert.equal(new Set(writes.map(file => file.toString())).size, 1);
    assert.deepEqual(await readWorkflowOutput(2, 627), writes[0]);
    assert.equal(await hasWorkflowOutput(2, 627), true);
    assert.deepEqual(await readdir(path.join(directory, "2", "outputs")), ["627.docx"]);
    assert.equal(await readWorkflowOutput(2, 628), null);
    assert.equal(await readWorkflowOutput(3, 627), null);
    await assert.rejects(storeWorkflowOutput(2, -1, bytes));
  } finally {
    if (previous === undefined) delete process.env.WORKFLOW_DOCUMENT_STORAGE_DIR;
    else process.env.WORKFLOW_DOCUMENT_STORAGE_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("workflow PDF preview retries conversion and reuses only the matching company's archived slip", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "workflow-preview-"));
  const previous = process.env.WORKFLOW_DOCUMENT_STORAGE_DIR;
  process.env.WORKFLOW_DOCUMENT_STORAGE_DIR = directory;
  try {
    const source = Buffer.from("archived slip");
    let conversions = 0;
    const convert = async (docx: Buffer) => {
      conversions++;
      return Buffer.concat([Buffer.from("PDF "), docx]);
    };
    await assert.rejects(getWorkflowPdfPreview(2, 629, source, async () => { throw Error("offline"); }), /offline/);
    const views = await Promise.all(Array.from({ length: 8 }, () => getWorkflowPdfPreview(2, 629, source, convert)));
    assert.equal(conversions, 1);
    for (const bytes of views) assert.deepEqual(bytes, Buffer.from("PDF archived slip"));
    await getWorkflowPdfPreview(2, 629, source, convert);
    assert.equal(conversions, 1);
    await getWorkflowPdfPreview(3, 629, source, convert);
    assert.equal(conversions, 2);
    const restored = await getWorkflowPdfPreview(2, 629, Buffer.from("restored slip"), convert);
    assert.deepEqual(restored, Buffer.from("PDF restored slip"));
    assert.equal(conversions, 3);
  } finally {
    if (previous === undefined) delete process.env.WORKFLOW_DOCUMENT_STORAGE_DIR;
    else process.env.WORKFLOW_DOCUMENT_STORAGE_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
