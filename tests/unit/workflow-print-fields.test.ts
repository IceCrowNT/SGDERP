import assert from "node:assert/strict";
import { test } from "node:test";
import { validateEditableOffice } from "../../src/lib/shared/document-runtime";
import { zipFixture } from "../helpers/ai-file-fixtures";

test("workflow printing accepts only PAGE in Word footers; editable documents retain their own policy", async () => {
  const pageNumber = '<w:fldSimple w:instr="PAGE"/>';
  const print = { allowFooterPageNumber: true };
  const inFooter = zipFixture({ "word/document.xml": "<w:body/>", "word/footer1.xml": pageNumber });
  await validateEditableOffice(inFooter, "docx", false, print);
  await assert.rejects(validateEditableOffice(inFooter, "docx"), /chưa hỗ trợ/);

  const inBody = zipFixture({ "word/document.xml": pageNumber });
  await assert.rejects(validateEditableOffice(inBody, "docx", false, print), /chưa hỗ trợ/);

  const otherField = zipFixture({ "word/document.xml": "<w:body/>", "word/footer1.xml": '<w:fldSimple w:instr="DATE"/>' });
  await assert.rejects(validateEditableOffice(otherField, "docx", false, print), /chưa hỗ trợ/);
});
