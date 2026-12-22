export function parseContractId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 2147483647 ? id : null;
}

// Một bản nội dung có thể có nhiều tệp, ví dụ PDF thương thảo và bản in sau ký nháy.
export function contractVersionPath(contractId: number, versionId: number, fileId: number) {
  return `/contracts/${contractId}?versionId=${versionId}&fileId=${fileId}`;
}

export function contractReportPath(contractId: number, reportId: number) {
  return `/contracts/${contractId}?reportId=${reportId}`;
}

export function contractReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const report = /^\/contracts\/(\d{1,10})\?reportId=(\d{1,10})$/.exec(value);
  if (report) {
    const [contractId, reportId] = report.slice(1).map(parseContractId);
    return contractId && reportId ? contractReportPath(contractId, reportId) : null;
  }
  const match = /^\/contracts\/(\d{1,10})\?versionId=(\d{1,10})&fileId=(\d{1,10})$/.exec(value);
  if (!match) return null;
  const [contractId, versionId, fileId] = match.slice(1).map(parseContractId);
  return contractId && versionId && fileId ? contractVersionPath(contractId, versionId, fileId) : null;
}
