// Chỉ chứa giới hạn xử lý tệp. Dùng được ở cả giao diện và máy chủ.
// Worker nhận cấu hình này qua workerData, không cần biết thông tin phiên hay hạn mức chat.
export const DOCUMENT_LIMITS = {
  files: {
    // Dung lượng tệp đầu vào/đầu ra (byte); 1 MiB = 1024 * 1024 byte.
    maxBytes: 10 * 1024 * 1024,
    // Bảo vệ giải nén DOCX/XLSX: số mục ZIP và tổng byte sau giải nén.
    zipEntries: 2000,
    zipExpandedBytes: 30 * 1024 * 1024,
    // Ảnh: pixel đầu vào, cạnh preview (px), chất lượng JPEG (1–100).
    imagePixels: 25_000_000,
    previewSide: 2048,
    jpegQuality: 88,
    // Đọc Word: ký tự toàn tệp và từng đoạn.
    wordChars: 300_000,
    paragraphChars: 15_000,
  },
  sheets: {
    // Giới hạn đầu vào: số sheet, tổng dòng, tổng ô, cột mỗi sheet.
    maxSheets: 20,
    maxRows: 100_000,
    maxCells: 200_000,
    maxColumns: 256,
    // Ký tự mỗi ô và ký tự JSON sau trích xuất.
    cellChars: 10_000,
    extractedChars: 5_000_000,
  },
  pdf: {
    // Số trang đọc/ghép PDF và số trang dựng lại thành Word.
    maxPages: 200,
    wordPages: 20,
    // Ký tự mỗi trang và tổng lớp chữ khi dựng Word.
    pageChars: 30_000,
    // Ký tự JSON của dữ liệu biểu mẫu khi kiểm tra PDF.
    formChars: 50_000,
    wordChars: 100_000,
    // Dưới số ký tự này cần đọc ảnh trang để nhận diện nội dung.
    visionThresholdChars: 20,
    // Ảnh nhúng tối đa (pixel), ảnh render tối đa (byte), hệ số phóng tối đa.
    imagePixels: 16_000_000,
    renderBytes: 8 * 1024 * 1024,
    renderScale: 2,
  },
  documents: {
    // Số ô tối đa trong một bảng tính tạo mới.
    cells: 20_000,
  },
  workers: {
    // Bộ nhớ V8 (MiB), không phải giới hạn tổng RSS của cả tiến trình.
    sheetMemoryMb: 128,
    documentMemoryMb: 256,
    // Thời gian worker đọc bảng tính / đọc ghi tài liệu / LibreOffice (ms).
    sheetTimeoutMs: 15_000,
    documentTimeoutMs: 30_000,
    officeTimeoutMs: 45_000,
    // Dung lượng stdout/stderr tối đa của LibreOffice (byte).
    officeBufferBytes: 32_768,
  },
};
