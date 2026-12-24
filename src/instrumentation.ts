// Máy chủ Node của ERP tự quét hạn ngay khi khởi động, không phụ thuộc phiên trình duyệt.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build"
      && process.env.NODE_ENV !== "test" && process.env.CONTRACT_REMINDERS !== "off") {
    const { startContractReminders } = await import("./lib/contract-reminders");
    startContractReminders();
  }
}
