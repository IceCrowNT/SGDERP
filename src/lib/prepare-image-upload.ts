// Browser upload form: normalize orientation and reduce the image before sending it.
export async function prepareImageUpload(file: File, maxEdge: number, fit: "square" | "inside") {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => header[i] === byte);
  const isWebp = String.fromCharCode(...header.slice(0, 4)) === "RIFF"
    && String.fromCharCode(...header.slice(8, 12)) === "WEBP";
  if (!isJpeg && !isPng && !isWebp) throw Error("Chỉ nhận ảnh JPEG, PNG hoặc WebP hợp lệ.");

  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement("canvas");
  try {
    image.src = url;
    await image.decode().catch(() => { throw Error("Trình duyệt không đọc được ảnh. Hãy chọn ảnh khác hoặc xuất lại ảnh nhỏ hơn."); });
    const { naturalWidth: width, naturalHeight: height } = image;
    const side = Math.min(width, height);
    const cropWidth = fit === "square" ? side : width;
    const cropHeight = fit === "square" ? side : height;
    const scale = Math.min(1, maxEdge / Math.max(cropWidth, cropHeight));
    canvas.width = Math.max(1, Math.round(cropWidth * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Trình duyệt không thể thu nhỏ ảnh.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (width - cropWidth) / 2, (height - cropHeight) / 2,
      cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("Không thể tạo ảnh thu nhỏ.")), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}
