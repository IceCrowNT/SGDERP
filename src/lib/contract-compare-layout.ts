// Hình học trang chỉ dùng để ghép trang và tìm khe trắng, không nhận dạng ký tự.
export function pageLayout(pixels: Uint8ClampedArray, width: number, height: number) {
  const rows = new Float32Array(height);
  const profile = new Float32Array(256);
  const margin = Math.floor(width * 0.035);
  let mass = 0;
  for (let y = 0; y < height; y++) {
    let dark = 0;
    for (let x = margin; x < width - margin; x++) {
      const i = 4 * (y * width + x);
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] < 490) dark++;
    }
    // Bỏ sọc máy quét và đường kẻ dọc mảnh của bảng.
    rows[y] = Math.max(0, Math.min(0.23, dark / width) - 0.008);
    if (y > height * 0.03 && y < height * 0.9) {
      profile[Math.floor(y * profile.length / height)] += rows[y];
      mass += rows[y];
    }
  }
  const norm = Math.sqrt(profile.reduce((s, v) => s + v * v, 0));
  if (norm) for (let i = 0; i < profile.length; i++) profile[i] /= norm;
  return { rows, profile, blank: mass === 0 };
}
export type PageLayout = ReturnType<typeof pageLayout>;

// Bản giấy có thể bị dịch dọc vài mm khi đi qua máy quét.
export function layoutScore(a: PageLayout, b: PageLayout) {
  let best = 0;
  const n = a.profile.length;
  for (let k = -6; k <= 6; k++) {
    const scale = 1 + k / 100;
    for (let dy = -10; dy <= 10; dy++) {
      let score = 0;
      for (let y = 0; y < n; y++) {
        const j = Math.round((y - n / 2) * scale + n / 2) + dy;
        score += a.profile[y] * (b.profile[j] ?? 0);
      }
      best = Math.max(best, score);
    }
  }
  return best;
}

// Tìm độ co và dịch tốt nhất theo các nét ngang trên ảnh thật của cặp trang.
export function alignLayout(a: PageLayout, b: PageLayout) {
  let best = -Infinity, scale = 1, offset = 0;
  const n = a.rows.length, m = b.rows.length;
  for (let k = -12; k <= 12; k++) {
    const factor = 1 + k * 0.005;
    for (let shift = -Math.floor(m * 0.04); shift <= m * 0.04; shift += 2) {
      let score = 0;
      for (let i = Math.floor(n * 0.06); i < n * 0.92; i += 2) {
        const j = Math.round((i / n - 0.5) * factor * m + m / 2 + shift);
        score += a.rows[i] * (b.rows[j] ?? 0);
      }
      if (score > best) {
        best = score;
        scale = factor;
        offset = shift / m;
      }
    }
  }
  return (y: number) => (y - 0.5) * scale + 0.5 + offset;
}

export function whiteGap(layout: PageLayout, target: number) {
  const rows = layout.rows, y = Math.round(target * rows.length);
  for (let d = 0; d <= rows.length * 0.012; d++) {
    for (const i of [y - d, y + d]) {
      if (rows[i] === 0 && rows[i - 1] === 0) return i / rows.length;
    }
  }
  throw new Error("Không tìm được khoảng trống để tách vùng.");
}
