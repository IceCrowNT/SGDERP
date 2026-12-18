// Lỗi có nội dung an toàn để nơi nhận tệp báo lại cho người dùng.
export class AttachmentError extends Error {}

// Giữ phần cuối để tên tệp dài vẫn còn đuôi định dạng.
export function safeAttachmentName(name: string) { return name.replace(/[\\/\x00-\x1f\x7f]/g, "_").slice(-200); }
