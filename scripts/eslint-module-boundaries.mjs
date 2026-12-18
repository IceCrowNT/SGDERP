import path from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const shared = path.join(src, "lib", "shared");

function inside(file, folder) {
  return file === folder || file.startsWith(folder + path.sep);
}

// So sánh đường dẫn đã chuẩn hóa để cả bí danh @/ và đường dẫn tương đối đều chịu cùng quy tắc.
const moduleBoundaries = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      component: "Backend không lấy mã hoặc kiểu từ giao diện. Đặt hợp đồng dữ liệu tại thư viện của phân hệ sở hữu.",
      business: "Tiện ích kỹ thuật dùng chung chỉ được phụ thuộc vào thư viện ngoài hoặc mã trong src/lib/shared.",
    },
  },
  create(context) {
    const file = context.filename;
    function check(source) {
      if (!source) return;
      const name = source.type === "TemplateLiteral" && !source.expressions.length
        ? source.quasis[0].value.cooked : source.value;
      if (typeof name !== "string") return;
      const target = name.startsWith("@/") ? path.resolve(src, name.slice(2))
        : /^(?:\.{1,2}\/|\/)/.test(name) ? path.resolve(path.dirname(file), name) : null;
      if (!target) return;
      if (inside(target, path.join(src, "components"))) {
        context.report({ node: source, messageId: "component" });
      } else if (inside(file, shared) && !inside(target, shared)) {
        context.report({ node: source, messageId: "business" });
      }
    }
    return {
      ImportDeclaration: node => check(node.source),
      ExportNamedDeclaration: node => check(node.source),
      ExportAllDeclaration: node => check(node.source),
      ImportExpression: node => check(node.source),
      TSImportType: node => check(node.source ?? node.argument?.literal),
      TSExternalModuleReference: node => check(node.expression),
      "CallExpression[callee.name='require']": node => check(node.arguments[0]),
    };
  },
};

export default moduleBoundaries;
