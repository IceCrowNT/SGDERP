# Tính năng ERP gắn với tài khoản, nhân sự hay phòng ban?

Đối chiếu ngày **26/11/2026** theo mã nguồn và schema Prisma của SDG ERP. Các mục 1–3 mô tả hành vi của bản ERP hiện tại. Mục 4 ghi riêng các tính năng còn ở bước kế hoạch hoặc bản nháp.

## 1. Tra nhanh

| Muốn biết điều gì? | Tra theo | Ví dụ |
| --- | --- | --- |
| Ai đăng nhập, được bấm nút nào, ai đã bấm? | **Tài khoản** | Mật khẩu, vai trò, quyền báo xong, tài khoản ghi trong lịch sử. |
| Việc giao cho ai, ai dùng thiết bị, ai ngồi ở bàn này? | **Hồ sơ nhân sự** | Một người có hai tài khoản vẫn chỉ có một danh tính khi nhận việc hoặc sử dụng máy tính. |
| Việc đang chờ đơn vị nào giao, đơn vị nào quản lý thiết bị hay nhận phụ kiện? | **Phòng ban** | Một ticket gửi HCNS vào một hàng đợi chung. Người phụ trách phòng giao cho một nhân sự. |
| Máy in đặt ở đâu, lượng mực còn lại là bao nhiêu? | **Vị trí vật lý** hoặc **mặt hàng trong công ty** | Máy in có vị trí đặt riêng. Mực in tiêu hao có tồn chung theo mặt hàng. |

Một tài khoản có thể liên kết tối đa một hồ sơ nhân sự trong cùng công ty. Một hồ sơ có thể chưa có tài khoản hoặc có nhiều tài khoản. Hồ sơ có tối đa một phòng công tác tại một thời điểm. Người phụ trách của mỗi phòng cũng được chọn bằng hồ sơ nhân sự. [Schema dữ liệu](../prisma/schema.prisma) · [Cách hệ thống xác định người và quyền khi đăng nhập](../src/lib/account-session.ts)

```mermaid
flowchart LR
    A["Tài khoản A"] --> N["Hồ sơ của Nam"]
    B["Tài khoản B"] --> N
    N -->|thuộc| P["Phòng công tác"]
    V["Ticket giao cho Nam"] -->|người thực hiện| N
    Q["Ticket gửi cả phòng"] -->|chờ phân công| P
```

## 2. Bảng tra theo tính năng

| Tính năng | Dữ liệu gắn với | Khi sử dụng |
| --- | --- | --- |
| Đăng nhập và phân quyền | **Tài khoản** | Mật khẩu, phiên đăng nhập, trạng thái khóa và vai trò riêng từng tài khoản. Cấp quyền cho A chỉ có hiệu lực với A. [Phân quyền](plans/ROLE-MANAGEMENT-CHECKLIST.md) |
| Hồ sơ của tôi | **Nhân sự** cho thông tin cá nhân, **tài khoản** cho cài đặt đăng nhập và AI | Đổi điện thoại, email, địa chỉ hoặc ảnh từ A thì B cùng nhân sự thấy thông tin mới. Đổi mật khẩu hoặc hướng dẫn riêng cho trợ lý AI chỉ tác động A. [Xử lý hồ sơ](../src/actions/profile.ts) |
| Nhân sự, phòng công tác và cấp quản lý | **Nhân sự + phòng ban** | Công việc ưu tiên quản lý trực tiếp được chỉ định riêng. Nếu chưa chỉ định, hệ thống tìm người phụ trách phòng. Với chính trưởng phòng, hệ thống tìm người phụ trách khác ở cấp trên. [Cách xác định quản lý](../src/lib/employee-manager-resolution.ts) |
| Bàn làm việc và Công việc của tôi | **Nhân sự + quyền tài khoản** đối với việc hỗ trợ | Số việc trên Bàn làm việc và danh sách ở phân hệ Công việc cùng đọc các ticket liên quan. Mở từ hai menu vẫn là cùng một việc. [Bàn làm việc](../src/app/(dashboard)/page.tsx) · [Phạm vi xem và xử lý công việc](../src/lib/support-task-access.ts) |
| Ticket giao đích danh | **Nhân sự** | Người yêu cầu, người được giao, người thực hiện, quản lý và người nghiệm thu đều được xác định theo hồ sơ. Khi chọn người nhận, hệ thống lấy phòng hỗ trợ từ hồ sơ người đó. [Thiết kế công việc](plans/TASK-MANAGEMENT-CHECKLIST.md) |
| Ticket gửi cả phòng | **Phòng ban → nhân sự** | Trước khi giao có một đầu việc chung. Thành viên đang làm việc trực thuộc phòng có tài khoản đủ quyền xem nhận thông báo, trừ người vừa thao tác. Người phụ trách phòng có quyền điều phối chọn người nhận. Người được giao có quyền thực hiện mới xác nhận nhận việc. [Quy tắc công việc](../.agents/rules/TASK-MANAGEMENT-RULES.md) |
| Thông báo và lịch sử ticket | **Tài khoản** nhận thông báo, **tài khoản + nhân sự** trong lịch sử | Mỗi tài khoản nhận có trạng thái đã đọc riêng. Khi hai tài khoản của một người lần lượt nhận việc và báo xong, lịch sử phân biệt được tài khoản ở mỗi lần thao tác. [Xử lý sự kiện và thông báo](../src/actions/support-task.ts) |
| Tệp và bằng chứng của ticket | **Công việc** giữ tệp, **tài khoản** là người tải lên | Người có quyền xem ticket được xem tệp. Khi báo xong, chỉ chọn được bằng chứng chưa gắn với lần báo xong nào và do chính tài khoản hiện tại tải lên. [Đọc tệp](../src/app/media/task-files/%5Bid%5D/route.ts) · [Xử lý báo xong](../src/actions/support-task.ts) |
| Hội thoại, tệp và công việc của trợ lý AI | **Tài khoản** | Mỗi tài khoản có lịch sử chat, tệp, công việc AI và hạn mức riêng. Bản nháp yêu cầu hỗ trợ nằm trong chat của A. Khi A xác nhận gửi, ticket mới đi theo người hoặc phòng đã chọn. [Trợ lý AI](plans/AI-ASSISTANT-CHECKLIST.md) · [Ticket soạn qua AI](../.agents/rules/TASK-MANAGEMENT-RULES.md) |
| Cấu hình AI và nhật ký hệ thống | **Công ty + tài khoản** | Kết nối AI và cấu hình model theo tác vụ dùng chung trong công ty. Quyền quản trị cấp cho từng tài khoản. Nhật ký hoạt động ghi tài khoản thao tác khi có và đối tượng bị thay đổi. [Cài đặt hệ thống](plans/SYSTEM-SETTINGS-CHECKLIST.md) · [Ghi nhật ký](../src/lib/audit.ts) |
| Tài sản từng chiếc | **Nhân sự sử dụng + phòng quản lý + vị trí đặt** | Ba liên kết độc lập. Nam chuyển phòng công tác thì phòng quản lý và vị trí chiếc máy vẫn giữ giá trị đã gán. Muốn sửa thiết bị cần tài khoản có quyền quản lý tài sản. [Quy tắc tài sản](../.agents/rules/ASSET-MANAGEMENT-RULES.md) |
| Vật tư tiêu hao và phụ kiện | **Mặt hàng + công ty**, có thể có **phòng quản lý** | Tiêu hao tính tồn chung. Phụ kiện theo nơi giữ và lần cấp. Khi cấp phát, chọn một nhân sự hoặc một phòng nhận. Giao dịch ghi riêng tài khoản lập phiếu. [Quy tắc vật tư](../.agents/rules/INVENTORY-MANAGEMENT-RULES.md) · [Kiểm tra đích cấp phát](../src/lib/validations/inventory.ts) |
| Vị trí, chỗ ngồi và bản đồ 3D | **Vị trí vật lý** liên kết với **nhân sự** và **thiết bị** | Bản đồ đặt người theo chỗ làm việc đã gán, đặt thiết bị theo nơi đặt. Người thuộc HCNS có thể xuất hiện tại bàn ở phòng khác. Xem bản đồ cần quyền Vị trí, xem người cần thêm quyền Nhân sự, xem thiết bị cần thêm quyền Tài sản. [Dữ liệu hiển thị trên bản đồ](../src/actions/office-building.ts) |

## 3. Ví dụ một nhân sự có hai tài khoản

Giả sử tài khoản A và B đều đang hoạt động, cùng gắn với hồ sơ của **Nam**. Một đồng nghiệp gửi yêu cầu “Đổ mực máy in” đích danh cho Nam.

| Tình huống | Kết quả |
| --- | --- |
| A và B đều có quyền xem và thực hiện công việc | A nhận việc, B có thể báo xong. Cả hai cùng thấy trạng thái mới của một ticket. |
| A có quyền thực hiện, B chỉ có quyền xem | B thấy việc của Nam và trạng thái hiện tại. Nút báo xong chỉ dùng được từ A. |
| A và B cùng nhận thông báo về ticket, Nam mở thông báo trên A | Thông báo trên B vẫn chưa đọc. Khi chính Nam thực hiện hành động tiếp theo, hệ thống loại cả A và B khỏi danh sách nhận thông báo cho hành động đó. |
| Nam đã tải ảnh bằng chứng từ A, sau đó mở ticket bằng B | B xem được ảnh nếu còn quyền xem ticket. Muốn chọn chính ảnh đã tải đó cho lần báo xong, Nam dùng A. |
| Ticket cần nghiệm thu sau khi Nam báo xong | Người nghiệm thu phải là một nhân sự khác có quyền nghiệm thu. Đăng nhập B vẫn được nhận diện là Nam. |

Tài khoản hệ thống chưa gắn nhân sự vẫn có thể đổi mật khẩu. Để dùng phân hệ Công việc, tài khoản cần gắn với một nhân sự đang làm việc và có quyền phù hợp. Khi HR ghi nhận một người đã nghỉ việc, hệ thống khóa các tài khoản đang mở gắn với hồ sơ đó. [Kiểm tra quyền công việc](../src/lib/support-task-access.ts) · [Vòng đời nhân sự](../src/actions/employee.ts) · [Hồ sơ cá nhân](../.agents/rules/PROFILE-DASHBOARD-RULES.md)

## 4. Các liên kết còn trong kế hoạch

| Tính năng | Phạm vi dự kiến | Trạng thái |
| --- | --- | --- |
| Báo cáo công việc tuần HCNS | Một báo cáo theo **công ty, phòng và kỳ tuần**. Lịch sử ghi **tài khoản** sửa. Tên người thực hiện trong dòng Excel dự kiến giữ dạng văn bản. | Đã có plan. Còn chờ chốt ai được sửa, ai được chốt và phạm vi ủy quyền. [Plan báo cáo tuần](plans/WEEKLY-REPORT-CHECKLIST.md) |
| Thư viện tài liệu và biểu mẫu | Ưu tiên tài liệu **dùng chung toàn công ty**. Khu vực **phòng ban** và khu vực **cá nhân theo tài khoản** nằm ở giai đoạn sau. | Bước đầu đang phân tích. Tệp riêng trong chat AI hiện đã có. [Plan thư viện, mục A.6](plans/DOCUMENT-MANAGEMENT-CHECKLIST.md) |
| Quy trình và duyệt nhiều bước | Bản nháp tham chiếu **nhân sự** gửi và xử lý từng bước, kiểm tra quyền theo **tài khoản**. | **0%**, người phụ trách chưa duyệt plan hoặc nghiệm thu. Ticket hỗ trợ hiện có luồng nhận, báo xong và nghiệm thu riêng. [Plan Quy trình](plans/WORKFLOW-CHECKLIST.md) |
