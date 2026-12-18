// Chỉ đưa địa chỉ ERP vào mã QR khi trang đang mở khớp với máy chủ nhận yêu cầu.
export function requestOrigin(headers: Pick<Headers, "get">, requestUrl?: string) {
  const source = headers.get("origin") || headers.get("referer") || requestUrl;
  if (!source) return undefined;
  try {
    const url = new URL(source);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.host !== (headers.get("host")?.toLowerCase() || (requestUrl && new URL(requestUrl).host))) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}
