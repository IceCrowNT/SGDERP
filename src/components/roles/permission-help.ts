import type { AiAction, AnnualPlanAction, ContractAction, ROLE_MODULES, WorkflowAction } from "@/lib/role-catalog";
import type { TaskAction } from "@/lib/support-task-permissions";

type ModuleHelp = {
  [M in (typeof ROLE_MODULES)[number] as M["code"]]: Record<Exclude<M["levels"][number], "NONE">, string>;
};

export const moduleHelp = {
  SUPPLIERS: { MANAGE: "Thêm, sửa thông tin thụ hưởng và ngừng sử dụng nhà cung cấp trong công ty." },
  PAYMENT_ACCOUNTANT: { MANAGE: "Kiểm tra và duyệt hoặc trả bổ sung sau khi trưởng phòng ban duyệt." },
  PAYMENT_CHIEF: { MANAGE: "Duyệt hoặc trả bổ sung ở bước kế toán trưởng." },
  PAYMENT_CFO: { MANAGE: "Duyệt hoặc trả bổ sung ở bước Giám Đốc Tài Chính." },
  PAYMENT_DIRECTOR: { MANAGE: "Phê duyệt cuối cùng hoặc trả bổ sung hồ sơ thanh toán." },
  PAYMENT_CREATE: { MANAGE: "Lập phiếu mới từ Tài chính hoặc chat, lưu nháp và trình duyệt." },
  PAYMENT_VIEW_ALL: { VIEW: "Xem mọi phiếu đã trình trong công ty, kể cả phiếu đang bổ sung và chứng từ kèm theo. Được in khi duyệt xong." },
  ACCOUNTING_SOP: {
    VIEW: "Tra cứu các bộ SOP và chứng từ cần nộp của công ty.",
    MANAGE: "Tạo và chỉnh mẫu SOP kế toán của công ty. Khi lưu, mẫu được phát hành ngay.",
  },
  DOCUMENT_COLLAB: { MANAGE: "Khi có thêm quyền Xem tài liệu, tài khoản có thể tải lên và sửa tài liệu trong thư viện của phòng mình. Để xóa tài liệu phòng, cần quyền Quản lý tài liệu." },
  DOCUMENTS: {
    VIEW: "Đọc tài liệu chung của công ty và tài liệu của phòng mình. Trong thư viện cá nhân, được thêm, sửa và xóa tài liệu của chính mình.",
    MANAGE: "Ngoài quyền xem, được thêm, sửa, xóa và khôi phục tài liệu chung của công ty và tài liệu của phòng mình. Thư viện cá nhân của đồng nghiệp vẫn riêng tư.",
  },
  INVENTORY: {
    VIEW: "Tra cứu mặt hàng, số lượng tồn và lịch sử nhập, xuất, cấp phát trong công ty.",
    MANAGE: "Thêm hoặc sửa mặt hàng, nhập kho, ghi nhận tiêu hao, cấp và thu hồi phụ kiện. Các thao tác này làm thay đổi số lượng tồn hoặc nơi giữ.",
  },
  ASSETS: {
    VIEW: "Xem danh sách, hồ sơ thiết bị, người sử dụng, vị trí và lịch sử thay đổi của tài sản trong công ty.",
    MANAGE: "Quản lý loại và hồ sơ tài sản, cập nhật tình trạng, gán hoặc chuyển thiết bị sang người sử dụng hay vị trí khác.",
  },
  LOCATIONS: {
    VIEW: "Xem cây vị trí và mở bản đồ 3D. Để xem người hoặc thiết bị tại vị trí, tài khoản cần thêm quyền Xem nhân sự hoặc Xem tài sản tương ứng.",
    MANAGE: "Tạo, sửa, ngừng sử dụng hoặc xóa vị trí khi đủ điều kiện. Trên bản đồ 3D, được liên kết phòng và bố trí bàn. Gán người hoặc thiết bị cần quyền Quản lý của phân hệ tương ứng.",
  },
  HR_LEAVE: { MANAGE: "Xem sổ phép, sửa ngày vào làm trong hồ sơ nhân sự, cập nhật ngày nghỉ và xuất Excel của công ty." },
  HR: {
    VIEW: "Xem danh sách, hồ sơ nhân sự và cơ cấu phòng ban trong công ty.",
    MANAGE: "Thêm và sửa hồ sơ, chuyển phòng, ghi nhận nghỉ việc, quản lý phòng ban và chọn người phụ trách phòng.",
  },
  ACCOUNTS: { MANAGE: "Tạo và liên kết tài khoản với nhân sự, khóa hoặc mở tài khoản, đặt lại mật khẩu. Khi gán vai trò, chỉ được cấp quyền trong phạm vi mình có, trừ khi có thêm quyền Quản lý vai trò." },
  ROLES: {
    VIEW: "Xem vai trò, các quyền trong từng vai trò và các vai trò đã gán cho tài khoản.",
    MANAGE: "Tạo và sửa vai trò, xóa vai trò tùy chỉnh chưa dùng, gán hoặc gỡ vai trò của tài khoản. Người có quyền này có thể cấp mọi quyền trong ma trận cho tài khoản trong công ty.",
  },
  AUDIT: { VIEW: "Tra cứu nhật ký hoạt động của công ty để biết tài khoản nào đã thực hiện thao tác gì và vào lúc nào." },
} satisfies ModuleHelp;

export const contractHelp: Record<ContractAction, string> = {
  CREATE: "Lập hồ sơ và cập nhật thông tin sổ của hồ sơ mình lập sau khi hoàn thành. Người lập cần đang làm việc và có phòng công tác. Nút dừng hồ sơ của mình trước khi ký nháy đang tạm ẩn.",
  READ_ALL: "Xem mọi hồ sơ trong công ty, kể cả hồ sơ chưa tham gia. Quyền này không cho phép sửa, duyệt hoặc lưu trữ.",
  MANAGE: "Xem toàn bộ hợp đồng trong công ty và cập nhật thông tin sổ sau khi hoàn thành. Nút dừng hồ sơ đã trình trước khi ký nháy đang tạm ẩn.",
  KHDT_APPROVE: "Nhận lượt đầu khi phòng KHĐT chọn Qua Ban QLDA. Duyệt để chuyển đến Ban QLDA hoặc trả người lập bổ sung.",
  BQLDA_APPROVE: "Nhận lượt thứ hai khi phòng KHĐT chọn Qua Ban QLDA. Duyệt để chuyển đến Pháp chế hoặc trả người lập bổ sung.",
  LEGAL_REVIEW: "Thẩm định hồ sơ được giao đích danh. Để nhận cả lượt chung của Pháp chế, cần thêm quyền Giao việc thẩm định.",
  LEGAL_ASSIGN: "Cùng với quyền Thẩm định pháp chế, được nhận lượt chung và giao cho người đủ quyền thẩm định trong công ty.",
  CHIEF_APPROVE: "Xử lý lượt Kế toán trưởng trước khi chuyển đến Trưởng phòng Kế toán và tham gia duyệt cuối khi được giao.",
  ACCOUNTING_APPROVE: "Xử lý lượt Trưởng phòng Kế toán sau Kế toán trưởng và tham gia duyệt cuối khi được giao.",
  UPLOAD_SCAN: "Nhập bản quét đã ký cho hồ sơ được phân công. Cần quyền Quản lý lưu trữ hợp đồng để quyết định lưu hoặc hủy.",
  MANAGE_DEADLINES: "Đặt số ngày xử lý từng bước cho lượt hợp đồng mới của công ty. Quyền đọc và duyệt hồ sơ được cấp riêng.",
  ARCHIVE: "Đối chiếu, yêu cầu kiểm tra lại, xác nhận lưu hoặc hủy hồ sơ được giao cho Văn thư. Cập nhật thông tin sổ sau khi hoàn thành trong phạm vi được xem.",
};

export const workflowHelp: Record<WorkflowAction, string> = {
  VIEW: "Đọc hồ sơ mình đã gửi, được giao hoặc từng xử lý, kể cả sau khi bước đó đã chuyển cho người khác.",
  CREATE: "Chọn mẫu đã phát hành và gửi hồ sơ theo quy trình. Tài khoản cần gắn với nhân sự đang làm việc và có phòng ban.",
  APPROVE: "Chọn kết quả duyệt theo các lựa chọn của bước đang giao cho mình, chẳng hạn duyệt hoặc trả về bổ sung.",
  EXECUTE: "Xử lý và xác nhận kết quả của bước công việc đang giao cho mình để hồ sơ đi tiếp.",
  MANAGE: "Xem hồ sơ toàn công ty và chuyển người xử lý. Để thiết kế và phát hành mẫu, cần thêm mức Quản lý ở cả Tài khoản đăng nhập và Vai trò và phân quyền. Duyệt hồ sơ vẫn cần được giao đúng bước.",
};

export const taskHelp: Record<TaskAction, string> = {
  VIEW: "Xem việc liên quan đến mình và hàng đợi của phòng trong phạm vi được phép.",
  CREATE: "Lập phiếu giao việc cho một người hoặc một phòng ban.",
  EXECUTE: "Nhận việc, cập nhật tiến độ, gửi bằng chứng và báo hoàn thành phần việc được giao.",
  ACCEPT: "Khi được chỉ định nghiệm thu, xác nhận kết quả hoặc trả việc để người thực hiện bổ sung.",
  MANAGE: "Phân công hoặc bàn giao việc trong phòng mình phụ trách. Người nghiệm thu vẫn do từng công việc xác định.",
};

export const annualPlanHelp: Record<AnnualPlanAction, string> = {
  VIEW: "Xem phần việc được giao cho mình trong kế hoạch đã có hiệu lực.",
  UPDATE: "Nhân sự đang làm việc có thể chia nhỏ phần việc được giao và cập nhật kết quả thực hiện.",
  MANAGE: "Người phụ trách phòng được lập, sửa bản nháp và trình kế hoạch của phòng đó. Khi kế hoạch được duyệt, có thể giao việc cho nhân sự.",
  VIEW_ALL: "Đọc các kế hoạch đã có hiệu lực của mọi phòng trong công ty. Bản nháp của phòng khác vẫn ngoài phạm vi quyền này.",
  APPROVE: "Nhân sự đang làm việc được duyệt hoặc trả lại kế hoạch phòng đang chờ duyệt. Người duyệt phải khác người đã trình, kể cả khi dùng tài khoản khác.",
};

export const aiHelp: Record<AiAction, string> = {
  MANAGE_CONNECTIONS: "Thêm, kiểm tra, cập nhật hoặc tạm dừng kết nối AI. Chọn kết nối mặc định và mô hình dùng cho từng tác vụ.",
  MANAGE_LIMITS: "Đặt hoặc điều chỉnh hạn mức sử dụng AI của từng tài khoản. Đối soát khoản sử dụng chưa xác định cần thêm quyền Xem mức sử dụng.",
  VIEW_USAGE: "Xem thống kê sử dụng AI của các tài khoản trong công ty để theo dõi chi phí và đối chiếu lượt sử dụng.",
};
