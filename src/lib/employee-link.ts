// Mã QR mở hồ sơ theo nhân sự. Quyền xem vẫn do trang Nhân sự kiểm tra.
export const employeeProfilePath = (employeeId: number) => `/employees?employeeId=${employeeId}`;
