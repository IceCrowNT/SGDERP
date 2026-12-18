import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

const eslint = new ESLint();
async function violations(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  assert.equal(result.fatalErrorCount, 0);
  return result.messages.filter(item => item.ruleId === "sdg/module-boundaries").map(item => item.messageId);
}

test("Backend không lấy cả kiểu lẫn mã giao diện qua bí danh hay đường dẫn tương đối", async () => {
  assert.deepEqual(await violations("src/actions/test.ts", `
    import type { Item } from "@/components/items";
    export { helper } from "../components/form";
    export * from "@/components/form";
    type Other = import("@/components/form").Other;
    const ui = import("../lib/../components/form");
    const form = require("@/components/form");
  `), Array(6).fill("component"));
  assert.deepEqual(await violations("src/app/api/test/route.ts", 'import "@/components/form"'), ["component"]);
  assert.deepEqual(await violations("src/components/test.tsx", 'import "@/components/form"'), []);
});

test("Tiện ích chung chỉ dùng mã chung hoặc thư viện ngoài, các phân hệ vẫn dùng được tiện ích", async () => {
  assert.deepEqual(await violations("src/lib/shared/test.ts", `
    import "./date";
    import "@/lib/shared/attachment";
    import "node:fs";
    import "jszip";
    export type { Task } from "../support-task";
    const fn = import("@/actions/asset");
  `), ["business", "business"]);
  assert.deepEqual(await violations("src/lib/test.ts", 'import "@/lib/shared/date"'), []);
});
