// Chỉ dùng ở đầu đoạn Word có đánh số tự động. Dấu phân cách và khoảng
// trắng thuộc lớp hiển thị PDF, còn số tiền, ngày tháng và chữ gõ tay thì không.
export function listMarker(text: string): string {
  return /^(?:[•◦▪●○■‣⁃–—\uF0B7-]|\(?(?:\d{1,5}(?:\.\d{1,5})*|[a-zđ]|[ivxlcdm]+)[.)]|\d{1,2}(?:\.\d{1,2})+)\s+/iu.exec(text)?.[0] ?? "";
}
