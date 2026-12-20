import { assetReturnPath } from "./asset-link";
import { contractReturnPath } from "./contract-link";

/** Chỉ giữ đường dẫn QR nội bộ đúng định dạng qua đăng nhập và đổi mật khẩu. */
export function qrReturnPath(value: unknown) {
  return assetReturnPath(value) ?? contractReturnPath(value);
}
