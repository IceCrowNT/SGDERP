// Chỉ tính các bước đã xong và còn hiệu lực. Khi chưa xác định được đường đi thì ẩn tỷ lệ.
export function stepProgress(done: number, total: number) {
  if (!Number.isSafeInteger(done) || !Number.isSafeInteger(total) || total < 1 || done < 0 || done > total) return null;
  const percent = done === total ? 100 : Math.min(99, Math.round(100 * done / total));
  return { done, total, percent };
}

export type StepProgress = ReturnType<typeof stepProgress>;
