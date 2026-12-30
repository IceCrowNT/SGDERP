# Kế hoạch SDG ERP — đọc nhanh

Cập nhật **29/12/2026**. [Ưu tiên chuyển từ 1Office sang SDG ERP](DIGITAL-TRANSFORMATION-CHECKLIST.md#ưu-tiên-tiếp-theo) theo thứ tự **Hợp đồng → Duyệt đề xuất → các nghiệp vụ còn lại theo nhu cầu**. Ngày áp dụng từng nghiệp vụ còn chờ xác nhận.

Khi tạo/cập nhật plan, đọc [Quy chuẩn lập và cập nhật plan](#quy-chuẩn-lập-và-cập-nhật-plan) bên dưới.

Giao diện nhân sự, tài khoản, phòng ban, profile, workflow, nhật ký và 3D đã có bản thử nghiệm. Kết quả kiểm thử trước đây nằm tại từng plan; không coi việc đọc code/DB trong lần rà soát này là chạy lại kiểm thử chức năng.

| Mảng | Hiện tại | Việc tiếp theo |
| --- | --- | --- |
| [Ranh giới phân hệ](MODULE-BOUNDARIES-CHECKLIST.md) | Đã chuẩn hóa nhóm 01–12 và [rà 11 tham chiếu nhóm 13–16](../RA-SOAT-PHU-THUOC-PHAN-HE.md#doi-chieu-13-16) | Đề xuất ưu tiên cấp tài khoản kèm hồ sơ. Hoãn rà soát luồng ghi từ AI |
| [Namespace DB](DATABASE-NAMESPACE-CHECKLIST.md) | Đã chuyển 34 bảng vào 9 nhóm, giữ tên/dữ liệu/FK và tài khoản DB | 81 kiểm thử tích hợp đạt; xem cây schema bằng DBeaver, Studio vẫn liệt kê model |
| [Kiến trúc thông tin & điều hướng](INFORMATION-ARCHITECTURE-CHECKLIST.md) | Đã triển khai/kiểm chứng menu chung, các thẻ hạng mục và lọc loại gọn; giữ shadcn/ui, tham chiếu Carbon/Fiori | Đã áp dụng khung/menu chung 18/11; dùng thử và rà mẫu trang riêng theo tác vụ |
| [Khách hàng, Tài chính, Dự án](DEPARTMENT-DEMO-CHECKLIST.md) | Tài chính hiện trên menu. Khách hàng và Dự án tạm ẩn, còn bản mẫu qua liên kết cũ | Chốt nhu cầu dùng chung trước khi mở lại |
| [Hồ sơ đề nghị kế toán](ACCOUNTING-REQUESTS-CHECKLIST.md) | 32 SOP; ĐNTT có bảng kê từ chứng từ, rà soát phiếu và chứng từ trên web, duyệt theo sáu vai trò và in bộ PDF sau duyệt | Cấp quyền thí điểm, nghiệm thu hóa đơn thật và chốt thực chi. |
| [Hợp đồng PC01](CONTRACT-MANAGEMENT-CHECKLIST.md) · [Lộ trình](../LO-TRINH-HOP-DONG-PC01.md) | Đã triển khai đến [mốc 6](../LO-TRINH-HOP-DONG-PC01.md#giai-doan-6) trên local. [Pháp chế sửa Word trên máy](CONTRACT-MANAGEMENT-CHECKLIST.md#lam-viec-word-phap-che) đã hỗ trợ Track Changes và tự động Accept All trên bản sao khi nộp. Đã có [xóa ý kiến](CONTRACT-MANAGEMENT-CHECKLIST.md#xoa-y-kien), [cất và dừng hồ sơ](CONTRACT-MANAGEMENT-CHECKLIST.md#dung-ho-so), [cài đặt và nhắc hạn](CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) và [tài liệu kèm theo](CONTRACT-MANAGEMENT-CHECKLIST.md#tai-lieu-kem-theo). Ký nháy, [đối chiếu bản quét, thông báo sai khác và duyệt lưu hoặc hủy](CONTRACT-MANAGEMENT-CHECKLIST.md#doi-chieu-ban-ky). Đã thử OCR trên mẫu, OpenAI mô phỏng. | Rà quyền lưu trữ, nhập bản quét, đọc toàn bộ và [hai quyền KHĐT, Ban QLDA](CONTRACT-MANAGEMENT-CHECKLIST.md#tham-dinh-khdt). Thử giấy thật, QR và kết nối OpenAI. |
| [Nhân sự/phòng ban](HR-CHECKLIST.md) | Có tổng quan `/hr` với tình trạng/phân bố nhân sự; đã có CRUD, tài khoản riêng, head kiêm nhiệm, tự khóa khi nghỉ việc; danh bạ theo phòng, hồ sơ bên phải, bảng phân trang, gán vị trí và giới tính tùy chọn | Chọn head thực tế, chốt phạm vi xem dữ liệu |
| [Phép năm, đơn xin nghỉ và ngày công](HR-ATTENDANCE-CHECKLIST.md) | Đã [nhập ngày vào làm từ bảng 2026](HR-ATTENDANCE-CHECKLIST.md#doi-chieu-hcns) cho các hồ sơ đã đối chiếu. Sổ và Excel tự tính không lương khi hết phép. Đã đối chiếu 57 người năm 2026 | Bổ sung 14 ngày vào làm, rà mức hưởng. Sau khi có luồng duyệt nhiều bước, cộng ngày từ đơn hoàn thành và nhập tay |
| [Điều phối Công việc và Quy trình](TASK-WORKFLOW-COORDINATION-CHECKLIST.md) | Plan tổng chờ đánh giá, gồm hỗ trợ, chỉ đạo và đề xuất cần duyệt | Thử ticket độc lập, chốt bảng thẩm quyền rồi mới thử bàn giao từ hồ sơ sang việc |
| [Công việc & phiếu giao việc](TASK-MANAGEMENT-CHECKLIST.md) | Tổng quan theo quyền, hàng đợi phòng, giao và bàn giao, nghiệm thu; giữ bộ lọc/nháp khi điều hướng, thông báo theo hành động; bốn bảng hiện có | 13 unit, 25 tích hợp, 7 E2E và build đạt; thử khôi phục, một luồng AI thật tra người → soạn nháp. Chờ pilot/nghiệm thu, cấu hình sao lưu và xử lý cảnh báo Next; báo cáo làm sau |
| [Báo cáo công việc tuần](WEEKLY-REPORT-CHECKLIST.md) | Đã lập plan 11/11, chưa triển khai: bảng giống Excel, sao chép kỳ cũ giữ hạn năm, nội dung JSONB, lịch sử và bản chốt | Làm sau công việc theo yêu cầu hiện tại; khi tiếp tục cần chốt kỳ/quyền/mẫu in |
| [Kế hoạch năm MVP](ANNUAL-PLANNING-CHECKLIST.md) | Trưởng phòng lập nháp, dùng AI để gợi ý đầu việc và việc con, tự chia quỹ điểm theo trọng số. Giám đốc duyệt trước khi việc có hiệu lực. | Dùng thử với trưởng phòng. Một hạng mục có thể theo dõi hồ sơ đã gửi của mẫu thuộc phòng. AI chia việc sau khi giao và tạo hồ sơ trực tiếp từ hạng mục thuộc đợt sau. |
| [Vai trò/phân quyền](ROLE-MANAGEMENT-CHECKLIST.md) | Đã có `/roles`, ma trận, gán/gỡ; seed có 3 vai trò mẫu, vận hành được thêm role tùy chỉnh | Rà người dùng/quyền thực tế; sửa mô tả HR còn gộp quyền vào 3D |
| [Workflow](WORKFLOW-CHECKLIST.md) | Bản thử thiết kế và chạy sơ đồ, có nhánh song song ALL, kho biểu mẫu và phiếu theo hồ sơ hoàn tất. Phiếu và bản in tài liệu đính kèm có QR hồ sơ ở góc dưới bên phải mỗi trang. 0% nghiệm thu vận hành. [Plan tài liệu/QR](WORKFLOW-DOCUMENT-QR-CHECKLIST.md) | Nghiệm thu luồng sơ đồ, phiếu đầu ra và đánh giá bản in chứng từ theo bước |
| [Tài khoản mặc định/Profile/Dashboard](PROFILE-DASHBOARD-CHECKLIST.md) | Đã có DEFAULT/tên tự sinh, profile; dashboard Bàn làm việc tách AI và Việc của tôi, giữ workflow theo quyền | Dùng thử chuông cá nhân cho Công việc và Quy trình |
| [Cài đặt hệ thống](SYSTEM-SETTINGS-CHECKLIST.md) | Có `/system`, Quản trị AI, cấu hình kết nối và hạn theo từng bước Hợp đồng | Quyền riêng tại /roles |
| [Quản lý thông báo](NOTIFICATION-MANAGEMENT-CHECKLIST.md) | Đã có chuông, âm báo và mã nhắc hạn Hợp đồng. Cài đặt nguyên tắc, Web Push và các nút thử đang ở bước đề xuất | [Rà soát thiết kế](NOTIFICATION-MANAGEMENT-CHECKLIST.md#quyet-dinh) và [nghiệm thu theo đợt](NOTIFICATION-MANAGEMENT-CHECKLIST.md#nghiem-thu) |
| [Trợ lý AI](AI-ASSISTANT-CHECKLIST.md) | Chat và tệp riêng cho tài khoản hợp lệ. Công cụ ERP theo quyền. Có bảng cập nhật nhiều tài sản, hộp việc cá nhân, kế toán, kế hoạch năm, thư viện, mặt bằng và quản trị. [Phạm vi bản thử](AI-ASSISTANT-CHECKLIST.md#công-cụ-nghiệp-vụ-trong-chat) | Nghiệm thu với model thật theo [bảng kiểm thử AI](../KIEM-THU-CONG-CU-AI.md). Đối soát chi phí OpenAI còn trong kế hoạch. |
| [Vị trí & không gian](LOCATION-MANAGEMENT-CHECKLIST.md) | Đã có cây `vi_tri`, quyền LOCATIONS, gán/chuyển/bỏ gán người hai chiều và xóa có xác nhận tự bỏ gán | Dùng thử nghiệp vụ; đã bổ sung chặn xóa/ngừng dùng vị trí còn tài sản |
| [Tài sản](ASSET-MANAGEMENT-CHECKLIST.md) | Đã có `/asset-management` với các thẻ hạng mục; `/assets` có lọc loại gọn, danh sách nhóm người/vị trí, bảng và panel sửa trực tiếp/tự lưu, hồ sơ có liên kết/tem QR, mua sắm/khấu hao tùy chọn; tìm theo phạm vi hoặc toàn cục, thêm/đổi theo ngữ cảnh. Đã nhập 89 hồ sơ, tổng 91; admin có ASSETS MANAGE, tích hợp 3D HCNS đã kiểm chứng | Đối chiếu 3 dòng nguồn còn giữ lại, xác minh hồ sơ và chọn người phụ trách để dùng thử |
| [Tài liệu](DOCUMENT-MANAGEMENT-CHECKLIST.md) | Dùng chung, phòng ban và cá nhân. Thư mục cha–con, sửa chung Word/Excel trong ERP. | Người phụ trách tự cấp quyền và thử báo cáo thật. |
| [Vật tư tiêu hao/Phụ kiện](INVENTORY-MANAGEMENT-CHECKLIST.md) | Tiêu hao ghi tại mặt hàng, tính tồn chung. Phụ kiện cấp và thu hồi theo nơi giữ. Dữ liệu liên kết workflow cũ được bảo toàn | Tự cấp quyền và dùng thử. VPP theo định mức lưu plan, bản quyền làm sau |
| [3D tòa nhà & các phòng](OFFICE-3D-CHECKLIST.md) | Mặt bằng 3 tầng; chi tiết dùng chung cho phòng đã liên kết. HCNS giữ 10 bàn gốc, KHĐT có 12 bàn lưu DB và giữ liên kết hai bàn cũ. Khung điều khiển dùng cùng Canvas. Gán người theo HR, tài sản theo ASSETS. Bảng phòng rút gọn thành hai tab; tìm người/tài sản sau khi nhập để tới vị trí, bật/tắt lớp bằng icon riêng và giữ sàn/tường/bàn. Menu chuột phải sửa hồ sơ theo đối tượng/quyền. Bản thử thêm/chỉnh bàn hoặc điểm thiết bị trong phòng đã liên kết; lưu riêng bố trí, gán tài sản ngay tại điểm mới. Quầy lễ tân dùng vị trí có sẵn trực thuộc tầng. [Đổi mẫu bàn và ghế](OFFICE-3D-CHECKLIST.md#chỉnh-sửa-bàn-và-ghế-trong-phòng) có xem trước | Xác nhận phòng còn lại ở tầng 1/3; nhận bản phác nhập bố trí DB và dùng thử bổ sung vị trí trên mô hình |
| [Số hóa/báo cáo](DIGITAL-TRANSFORMATION-CHECKLIST.md) | Đã lập dự thảo lộ trình chuyển đổi trước khi 1Office hết hạn ngày 30/12/2026 | Xác nhận đầu mối, cách bàn giao hồ sơ và phạm vi áp dụng |

## Đối chiếu plan với code và DB

Tra theo đối tượng mà từng tính năng sử dụng, gồm quyền tài khoản, trách nhiệm của nhân sự và phạm vi phòng ban. [Bảng liên kết tính năng ERP](../LIEN-KET-TINH-NANG-TAI-KHOAN-NHAN-SU-PHONG-BAN.md)

**Mốc đọc: 11/11/2026, 15:30 giờ Việt Nam.** Đọc route, component, Server Actions, quyền, Prisma schema và catalog PostgreSQL local `sdg_erp` bằng transaction **READ ONLY**. Có **15 bảng nghiệp vụ**, 17/17 migration đã áp dụng và khớp checksum; Prisma schema diff không có khác biệt. Đã đọc thêm FK/index và danh mục 12 trigger; diff Prisma không bao quát toàn bộ SQL tùy chỉnh. Đây là kiểm tra mức triển khai, không phải nghiệm thu hay kiểm toán toàn bộ hành vi.

| Plan | Mã nguồn đại diện | Dữ liệu thực tế | Độ tương ứng |
| --- | --- | --- | --- |
| [HR](HR-CHECKLIST.md) | `/employees`, `/departments`; actions [employee](../../src/actions/employee.ts), [department](../../src/actions/department.ts) | `nhan_su`, `phong_ban`; FK head và vị trí đã có | Khớp chức năng hồ sơ/cơ cấu/gán vị trí; phạm vi tài khoản trong plan còn giao với plan cá nhân và phân quyền |
| [Vai trò](ROLE-MANAGEMENT-CHECKLIST.md) | `/roles`; [role.ts](../../src/actions/role.ts), [catalog](../../src/lib/role-catalog.ts) | `vai_tro`, `quyen`, `vai_tro_quyen`, `tai_khoan_vai_tro` | Khớp RBAC; số role mẫu không phải số role vận hành. Mô tả HR trong catalog còn nhắc bản đồ 3D dù guard dùng LOCATIONS |
| [Workflow](WORKFLOW-CHECKLIST.md) | `/workflows`, `/workflows/[id]`; [workflow.ts](../../src/actions/workflow.ts), [phạm vi đọc](../../src/lib/workflow-access.ts) | 7 bảng workflow, gồm lượt và nhánh song song; giữ dữ liệu cũ | Bản thử lưu sơ đồ/chạy theo nhánh, gồm đường trả lại; 30/11 thêm cặp tách/hợp ALL, mỗi nhánh xử lý độc lập. Chờ nghiệm thu pilot. Đã nối thông báo bước xử lý và kết quả vào chuông cá nhân. Biểu mẫu động và điều kiện tự động còn kế hoạch |
| [Không gian cá nhân](PROFILE-DASHBOARD-CHECKLIST.md) | `/`, `/profile`, `/media/avatar/[file]`; [profile.ts](../../src/actions/profile.ts), [cấp tên](../../src/lib/account-defaults.ts) | Dùng lại `tai_khoan`, `nhan_su`, RBAC, workflow; cờ buộc đổi mật khẩu và trigger DEFAULT đã có | Khớp profile/dashboard/đổi mật khẩu/ảnh; không cần bảng profile/dashboard riêng. Chuông Công việc và Quy trình dùng chung lịch sử đã đọc theo tài khoản |
| [Vị trí](LOCATION-MANAGEMENT-CHECKLIST.md) | `/locations`; [location.ts](../../src/actions/location.ts), [LocationPeople](../../src/components/locations/LocationPeople.tsx) | `vi_tri`, FK từ `nhan_su`, audit dùng chung | Khớp cây, mã tự cấp, gán hai chiều, preview xóa và gỡ liên kết nguyên tử; tài sản chưa tích hợp |
| [3D](OFFICE-3D-CHECKLIST.md) | `/office-3d`; [office-building.ts](../../src/actions/office-building.ts), [BuildingCanvas](../../src/components/office-3d/building/BuildingCanvas.tsx) | Đọc `vi_tri` và `nhan_su`; ánh xạ riêng trong `var/office-3d/`, không có bảng 3D | Khớp nền viewer/HCNS và quyền. Bố cục PDF/bản phác đang được chỉnh ở công việc khác trong workspace sau mốc đọc; theo dõi tại plan 3D, không nghiệm thu trong lượt này |
| [Tài sản](ASSET-MANAGEMENT-CHECKLIST.md) | Chưa có route/action/component nghiệp vụ tài sản | Không có `loai_tai_san`, `tai_san` hoặc quyền ASSETS | Đúng trạng thái thiết kế. Đã sửa mô tả cũ về nền vị trí/3D trong plan; migration tài sản cũ trong Git không chứng minh tính năng hiện có |
| [Báo cáo tuần](WEEKLY-REPORT-CHECKLIST.md) | Chưa có route/action/component báo cáo tuần | Không có `bao_cao_tuan` hoặc quyền WEEKLY_REPORT | Khớp trạng thái chưa triển khai; JSONB/snapshot/xuất file mới là thiết kế. Không đồng nhất với menu `/tasks` |
| [Chuyển đổi số](DIGITAL-TRANSFORMATION-CHECKLIST.md) | Không có route/action tương ứng riêng | Không sở hữu bảng | Là lộ trình chung nhiều phân hệ, không tương ứng một tính năng phần mềm |

**Sau mốc đọc:** nền tài sản đã triển khai theo [plan tài sản](ASSET-MANAGEMENT-CHECKLIST.md); Nền tài sản thêm 2 quyền ASSETS; bản thử bố trí 3D ngày 13/11 bổ sung `vat_the_3d`, DB hiện có 18 bảng. Ngày 12/11 đã hoàn thành giao diện `/assets`, cấp ASSETS MANAGE cho admin theo yêu cầu; người dùng đã tạo PC01, gán tài sản từ 3D HCNS đã kiểm chứng. Bảng đối chiếu và số liệu dưới đây giữ nguyên ý nghĩa tại mốc đọc trước triển khai.

Số liệu tại mốc đọc: 72 nhân sự, 18 phòng ban, 3 tài khoản, 4 role (`ADMIN`, `DEFAULT`, `HR_MANAGER`, `ASSETS`), 20 quyền và 17 vị trí; 3 người đã gán vị trí, 2 phòng đã có head. Role mang mã `ASSETS` là dữ liệu vai trò tùy chỉnh, **không chứng minh đã có quyền hoặc tính năng tài sản**; không sửa/xóa role này. Những số liệu khác trong các biên bản cũ chỉ là kết quả tại thời điểm đó. Bằng chứng tổng hợp không chứa hồ sơ người/credential lưu cục bộ tại `outputs/plan-code-db-review/`.

**Ranh giới cần chuẩn hóa để mỗi plan ứng với một tính năng:**

| Phạm vi | Hiện tại | Hướng sắp xếp tiếp theo |
| --- | --- | --- |
| Tài khoản đăng nhập | `/accounts`, [account.ts](../../src/actions/account.ts) đã có; nghiệp vụ nằm rải ở HR, RBAC và cá nhân | Plan tài khoản riêng sở hữu cấp/khóa/mở/reset mật khẩu; HR chỉ dẫn liên kết cho luồng cấp kèm hồ sơ |
| Nhật ký hoạt động | `/audit-logs`, [audit.ts](../../src/lib/audit.ts), `nhat_ky_hoat_dong` đã có; chưa có plan riêng | Plan nhật ký riêng sở hữu tra cứu/quyền đọc; từng phân hệ vẫn sở hữu nội dung audit của mutation mình |
| Chuyển đổi số | Một checklist điều phối nhiều phân hệ trong `docs/plans/` | Chuyển về nhóm chiến lược/lộ trình khi chuẩn hóa; liên kết tới các plan tính năng |
| Công việc/cài đặt | `/tasks`, `/tasks/department`, `/settings` chỉ là trang chờ qua route dự phòng; có mã quyền lịch sử nhưng không có động cơ/bảng nghiệp vụ tương ứng | Không đánh dấu đã triển khai và không xem là báo cáo tuần; lập plan riêng khi có phạm vi cụ thể |

Các đề xuất tách/chuyển tài liệu trên chưa được thực hiện trong lượt đối chiếu. Phần UI mô tả HR trong catalog cũng chưa sửa; đã ghi việc còn lại tại plan phân quyền. Bảng này quản lý đối chiếu liên phân hệ, không thay đặc tả chi tiết ở từng plan.

## Quy chuẩn lập và cập nhật plan

Đây là nguồn chính về cấu trúc và cách viết plan của dự án; `AGENTS.md` chỉ dẫn tới mục này. Áp dụng cho plan mới; khi cập nhật plan cũ, chuẩn hóa phần thuộc phạm vi yêu cầu, không tự viết lại toàn bộ các phân hệ khác. Quy chuẩn không thay đổi phạm vi đã duyệt hoặc các điều kiện duyệt tại [AGENTS.md](../../AGENTS.md).

### 1. Hai phần trong cùng một plan

Mỗi plan tính năng có một phạm vi sở hữu rõ. Chức năng dùng chung được dẫn tới plan sở hữu, không duy trì đặc tả song song. Lộ trình điều phối nhiều tính năng phải được nhận diện riêng, không tính là một tính năng đã có code/DB.

Đầu file ghi ngày cập nhật, trạng thái thực tế, liên kết rule phân hệ và mục lục ngắn. Người phụ trách đọc phần A để quyết định; agent phải đọc cả A, B và rule liên quan trước triển khai.

| Phần | Nội dung cần có | Cách trình bày |
| --- | --- | --- |
| **A. Đặc tả yêu cầu** | Mục tiêu, phạm vi, người dùng được làm gì | Đoạn ngắn + bảng vai trò/thao tác |
| | Giao diện, tình huống sử dụng và luồng nghiệp vụ | Bảng màn hình/thao tác, sơ đồ luồng khi hữu ích |
| | Tiêu chí nghiệm thu, quyết định đã chốt/chờ xác nhận và trạng thái | Tiêu chí có mã để đối chiếu kiểm thử ở B |
| **B. Thiết kế kỹ thuật** | Kiến trúc; sơ đồ DB, trường, quan hệ và ràng buộc | Sơ đồ và mục `Thiết kế DB cần giữ` |
| | Cách tính quyền theo hành động và phạm vi dữ liệu; luồng tải lên/xem/tải xuống/chia sẻ tệp | Ma trận quyền, điều kiện kiểm tra phía server; ghi rõ không áp dụng nếu không có tệp |
| | Chuyển trạng thái, đồng thời, lịch sử, xử lý lỗi, migration và sao lưu/khôi phục | Bảng điều kiện và cách xử lý; nêu phần dùng lại hạ tầng chung |
| | Kiểm thử, bước triển khai, kết quả và việc còn lại | Checklist; mỗi tiêu chí nghiệm thu ở A có ca xác minh tương ứng |

Dùng đúng hai tiêu đề chính `## A. Đặc tả yêu cầu` và `## B. Thiết kế kỹ thuật`. Phần A mô tả điều người dùng cần và hành vi quan sát được; phần B giải thích cách hệ thống đáp ứng. Sơ đồ DB và thuật toán tính quyền đặt ở B; A chỉ mô tả ai được làm gì bằng ngôn ngữ nghiệp vụ. Luồng tệp phải phân biệt tải lên, xem, tải xuống và chia sẻ; không tự thêm chia sẻ công khai khi yêu cầu chưa có.

Phần A hướng tới đọc trong 3–5 phút, không chép lại bảng cột và thuật toán ở B. Phần B phải đủ để triển khai mà không đoán các quyết định quan trọng. Tính năng nhỏ được rút gọn hoặc ghi rõ mục không áp dụng, không thêm mục/sơ đồ cho đủ hình thức. Khi B quá dài, chuyển chi tiết sang tài liệu thiết kế được plan liên kết; không duy trì hai bản đặc tả giống nhau.

### 2. Bảng, sơ đồ và mô hình DB

- Dùng bảng cho thông tin cần so sánh: phạm vi, trường, quyền, trạng thái, phương án và tiêu chí kiểm tra. Dùng sơ đồ cho luồng hoặc quan hệ; giữ đoạn văn khi nội dung ngắn đã đủ rõ.
- Khi thiết kế mới/thay đổi quan hệ dữ liệu, có sơ đồ DB rút gọn phù hợp quy mô: đánh dấu bảng mới/dùng lại, quan hệ bắt buộc/tùy chọn và trạng thái dự kiến/đã triển khai. Liên kết tra cứu qua ID/JSON phải phân biệt với FK; dữ liệu lồng trong JSON không vẽ thành bảng SQL riêng.
- Giữ mục `Thiết kế DB cần giữ` ở phần B (hoặc liên kết từ mục đó tới thiết kế chi tiết). Giải thích lý do của quyết định có đánh đổi; không chỉ liệt kê tên cột.
- Dùng tiêu đề, đoạn và ô bảng ngắn; tránh biến một đoạn dài thành một ô bảng dài. Thuật ngữ kỹ thuật cần chú giải khi xuất hiện ở A; ưu tiên nhãn nghiệp vụ.
- Sơ đồ là phần nhìn nhanh của cùng thiết kế: thay quan hệ phải đối chiếu cả sơ đồ lẫn chi tiết. Không bắt buộc giao diện tương tác; Markdown/Mermaid có mục lục và liên kết đủ cho plan thông thường.

### 3. Quyết định, tiến độ và nghiệm thu

- Với đề xuất về logic nghiệp vụ, phần A ghi lý do chọn phương án cho Sao Đỏ và dẫn nguồn tham chiếu theo [quy tắc đối chiếu logic nghiệp vụ](../../AGENTS.md#doi-chieu-logic-nghiep-vu).
- Khi có bước nghiệp vụ phù hợp với AI, ghi đề xuất và mức ưu tiên vào phần A của plan theo [quy tắc đề xuất AI cho mọi tính năng](../../AGENTS.md#de-xuat-ai-cho-moi-tinh-nang).
- Phân biệt **đề xuất/chờ xác nhận**, **đã thống nhất thiết kế**, **đang triển khai**, **đã triển khai** và **đã kiểm chứng**. Ghi rõ giả định, quyết định còn thiếu và bước phụ thuộc; không tự biến đề xuất thành yêu cầu đã duyệt.
- `[x]` chỉ đánh dấu công việc có bằng chứng đã hoàn thành; `[ ]` là còn lại. Hoàn thành thiết kế hoặc kiểm thử kỹ thuật không đồng nghĩa được duyệt triển khai hoặc nghiệm thu vận hành.
- A tóm tắt các mốc, B sở hữu checklist thực hiện chi tiết; liên kết giữa hai phần, không sao chép từng checkbox ở cả hai.
- Tiêu chí hoàn thành phải kiểm tra được, bao gồm hành vi chính và tình huống lỗi/quyền/đồng thời phù hợp tính năng. Ghi kết quả thực tế và giới hạn kiểm chứng; không ghi đạt khi chưa chạy.
- Với tính năng có giao diện, phần A nêu tác vụ chính, điểm vướng, luồng thao tác và tiêu chí nghiệm thu UX; phần B ghi cách triển khai, ca kiểm thử và kết quả kiểm chứng theo mục [Nguyên tắc UX ưu tiên](../../.agents/rules/FRONTEND-RULES.md#8-nguyên-tắc-ux-ưu-tiên) của rule Frontend.

### 4. Một nơi quản lý và cập nhật hiện trạng

- Rule kỹ thuật chung giữ chuẩn ổn định; rule phân hệ giữ nghiệp vụ; plan giữ phạm vi, quyết định, tiến độ và kiểm chứng. Quyết định DB riêng ở plan/thiết kế được liên kết, không dồn vào rule DB chung.
- Mỗi quyết định có một nơi quản lý chi tiết; nơi khác chỉ tóm tắt và liên kết. Agent phải đối chiếu nguồn chính trước sửa; không coi bản tóm tắt là một đặc tả độc lập.
- Cập nhật mục hiện có, sửa cả tham chiếu/sơ đồ chịu ảnh hưởng; bỏ hoặc đánh dấu rõ nội dung lỗi thời. Không nối nhật ký từng lệnh, lặp lịch sử kiểm thử hoặc sao chép hiện trạng của phân hệ khác.
- Trước kết thúc: kiểm tra liên kết/anchor, tính nhất quán A–B–rule, trạng thái quyết định, checklist và diff; chỉ chạy kiểm thử mã khi có thay đổi mã cần kiểm chứng.
- Tên bảng/cột tra [Từ điển DB](../DATABASE-DICTIONARY.md), chuẩn đặt tên tra [rule DB](../../.agents/rules/DATABASE-RULES.md), hạ tầng/dependencies tra [Kiến trúc](../ARCHITECTURE.md). Không chép lại chuẩn chung vào plan.
- Lịch sử mã nguồn ở Git; bản nguyên trạng sáu plan trước lần rút gọn lưu cục bộ trong `outputs/ke-hoach-truoc-rut-gon/20261104-161557/`, có checksum. Bản sao là lịch sử, không thay thế quyết định hiện hành.

## Ô chọn dữ liệu có tìm kiếm — 12/11/2026

Theo yêu cầu cải thiện các danh mục dài: ô chọn trong form mở bảng tìm kiếm gọn, gõ có/không dấu, xem tên và ngữ cảnh sẵn có, chọn bằng chuột hoặc bàn phím. Nội dung gõ chỉ để lọc; lưu ID của lựa chọn hợp lệ, không tự tạo bản ghi mới. Các enum ngắn giữ select; hộp tìm/gán người tại vị trí/3D đã có tìm kiếm được giữ.

- [ ] Đề xuất bổ sung chuẩn ô chọn cho tính năng mới tại mục 6 của [rule Frontend](../../.agents/rules/FRONTEND-RULES.md): dùng ô tìm/chọn chung cho danh mục dài, thống nhất nhãn theo nguồn dữ liệu và làm rõ thông tin phụ. Chưa sửa rule chung; chờ duyệt nội dung theo [quy trình trong AGENTS.md](../../AGENTS.md#quy-trình-duyệt-ba-rule-kỹ-thuật-chung). Sửa hiển thị người phụ trách đã được duyệt riêng, theo [plan HR](HR-CHECKLIST.md#ô-chọn-có-tìm-kiếm--12112026).

- [x] Rà soát danh mục tham chiếu tại tài sản, nhân sự/phòng ban, tài khoản, vị trí và workflow; không cần đổi backend, quyền, DB hoặc ba rule kỹ thuật chung.
- [x] Xây `SearchableSelect` dùng Radix/UI hiện có, tích hợp form và bộ lọc danh mục; giữ giá trị đang chọn, trường tùy chọn và lựa chọn ngừng dùng theo nghiệp vụ.
- [x] Kiểm tra trên Chrome ở giao diện sáng và tối. Dòng đang được trỏ trong ô chọn dùng chung giữ nền xanh, tên và mô tả màu trắng khi rê chuột vào hoặc ra. Phím mũi tên chuyển màu xanh sang đúng dòng mới kể cả khi chuột còn trên dòng cũ.
- [x] 3 E2E mới đạt trên DB khôi phục riêng: tìm không dấu/nhiều từ, Enter/Esc và focus, không có kết quả, không tự gửi form hoặc lưu chữ nhập tự do, giá trị null/disabled, người trùng tên, lưu đúng ID và mobile/sáng/tối. Ảnh đã kiểm tra tại `outputs/searchable-select/`.
- [x] 35 E2E hồi quy đạt (tài sản, phòng ban, HR/tài khoản, vị trí, trường bắt buộc và workflow), cộng 3 ca mới là 38 ca. Ba ca chuyển trang hết thời gian chờ 5 giây khi Next dev biên dịch; chạy lại trên DB riêng với ngưỡng chờ phù hợp môi trường dev đạt. Không đổi logic đăng nhập hoặc mutation để xử lý timeout.
- [x] TypeScript/lint và build production Webpack trên app riêng đạt; build chạy lại sau nhắc bảo mật Next.js hiện có, không thay dependency. Admin trên cổng 4000 tìm không dấu và đóng danh sách bằng Esc đúng, không có lỗi JavaScript, không gửi form. Đã dọn DB thử; đối chiếu 17 bảng local: 14 bảng không đổi, giữ nguyên các cập nhật loại/tài sản/audit diễn ra đồng thời ngoài lượt đổi ô chọn. 136 liên kết/anchor trong 7 tài liệu và `git diff --check` đạt; backup, log, ảnh ở `outputs/searchable-select/`.

## Đề xuất ưu tiên tự lưu — 17/11/2026

**Đang chờ duyệt nội dung rule chung theo [AGENTS.md](../../AGENTS.md#quy-trình-duyệt-ba-rule-kỹ-thuật-chung).** Người phụ trách muốn ưu tiên tự lưu lựa chọn để giảm thao tác. Chỉ đề xuất thêm cuối mục 6 của [rule Frontend](../../.agents/rules/FRONTEND-RULES.md#6-form-trường-bắt-buộc-và-validation), giữ nguyên các câu hiện có; không sửa Backend/Database. Phạm vi chung là lựa chọn hợp lệ, độc lập hoặc nhóm trường đã đủ điều kiện; không đồng nghĩa mọi select đều ghi DB hoặc mọi form đều bỏ nút lưu. Trường bộ lọc tự áp dụng truy vấn, trường của form tạo mới chưa hoàn chỉnh chỉ cập nhật bản nháp.

Nội dung đề xuất thêm nguyên văn:

> - Ưu tiên tự lưu (auto-submit) cho thay đổi hợp lệ, có thể đảo ngược và có phạm vi rõ. Select, radio, checkbox hoặc switch lưu khi người dùng chốt lựa chọn; không lưu khi chỉ mở danh sách, gõ tìm kiếm hoặc di chuyển focus. Form tạo mới chưa đủ dữ liệu không tự tạo bản ghi.
> - Chỉ gửi trường đã đổi hoặc nhóm trường phụ thuộc cần lưu cùng nhau; không gửi cả form còn dang dở. Với text/số, chọn thời điểm lưu phù hợp như rời ô hoặc ngừng nhập, sau validation; không lưu mỗi phím và không lưu khi đang ghép ký tự.
> - Khi đã có nguồn lựa chọn, ưu tiên tìm/chọn giá trị hợp lệ thay cho nhập tự do. Tự tải dữ liệu phụ thuộc khi mở form hoặc đổi lựa chọn cha; chống gọi lặp và bỏ kết quả tải đã lỗi thời. Không tự chọn giá trị thay thế làm đổi ý định người dùng.
> - Hiển thị gần vùng sửa các trạng thái đang lưu, đã lưu, chưa lưu hoặc lỗi; chỉ báo đã lưu sau xác nhận từ server. Lỗi giữ bản nhập, chỉ rõ giá trị đang có hiệu lực và cách thử lại; không đóng form hoặc làm mất focus sau mỗi lần tự lưu.
> - Kiểm soát thứ tự lưu, gửi lặp và xung đột phiên bản; phản hồi cũ không ghi đè lựa chọn mới. Kiểm tra quyền, validation và audit phía server vẫn bắt buộc. Khi đóng hoặc rời màn hình, không âm thầm bỏ thay đổi đang chờ hoặc lưu lỗi.
> - Giữ bước Lưu/Áp dụng/Xác nhận khi nhóm dữ liệu cần hoàn chỉnh cùng nhau hoặc thay đổi có ảnh hưởng đáng kể, như khóa truy cập, phân quyền, ngân sách hay duyệt hàng loạt. Việc chọn tự lưu phải theo nghiệp vụ và khả năng sửa sai, không chỉ theo loại điều khiển.

- [x] Đối chiếu quy chuẩn hiện tại và mã cấu hình tác vụ AI; chuẩn bị nội dung cụ thể, lợi/hại và phạm vi áp dụng.
- [ ] Người phụ trách duyệt trong lượt tiếp theo; sau đó mới thêm rule và triển khai phần phụ thuộc. Luồng AI, mã liên quan và tiêu chí kiểm chứng tại [plan AI](AI-ASSISTANT-CHECKLIST.md#đề-xuất-tự-lưu-cấu-hình-tác-vụ--17112026).

## Rà soát tài liệu

- [x] Làm rõ trách nhiệm [luôn đề xuất phương án tốt hơn khi có thể](../../AGENTS.md#de-xuat-phuong-an-tot-hon) và [quyền phê duyệt ràng buộc mới của người dùng](../../AGENTS.md#quyet-dinh-rang-buoc-nghiep-vu) trên toàn dự án.
- [x] Bổ sung quy tắc viết gợi ý dùng chung đã được duyệt vào [mục 2 của rule Frontend](../../.agents/rules/FRONTEND-RULES.md#2-trình-bày-trực-quan). Áp dụng khi thiết kế và rà soát giao diện các phân hệ.
- [x] Ngày 20/11: chuẩn hóa quy chuẩn thành **A. Đặc tả yêu cầu / B. Thiết kế kỹ thuật** theo yêu cầu; tạo [plan công việc](TASK-MANAGEMENT-CHECKLIST.md) và rule phân hệ, đăng ký router. DB ở B, tiêu chí nghiệm thu A đối chiếu kiểm thử B; không tự viết lại toàn bộ plan cũ hoặc sửa ba rule kỹ thuật chung. Kết quả kiểm tra tài liệu theo B.7 của plan công việc.
- [x] Bổ sung 9 [nguyên tắc UX ưu tiên](../../.agents/rules/FRONTEND-RULES.md#8-nguyên-tắc-ux-ưu-tiên) vào rule Frontend theo đề xuất đã duyệt; quy chuẩn lập plan yêu cầu nêu tác vụ, điểm vướng và kiểm chứng UX tại A/B. Giữ nguyên các chuẩn kỹ thuật hiện có; cập nhật tài liệu chưa đồng nghĩa toàn bộ giao diện đã đáp ứng. Đã kiểm tra 52 liên kết/anchor và `git diff --check`; rule Frontend có 9.079 ký tự, dưới giới hạn 12.000. Không đổi mã nguồn/DB, không chạy lại kiểm thử ứng dụng cho thay đổi tài liệu này.
- [x] Đối chiếu toàn bộ plan với code và DB local ngày 11/11: ghi phạm vi sở hữu, phần chưa triển khai và các chỗ chưa tương ứng một tính năng tại bảng trên; sửa những mô tả hiện trạng lỗi thời đã xác minh. Không chạy lại bộ E2E toàn hệ thống hoặc thay DB/quyền trong lần đọc.
- [x] Gỡ công cụ hồ sơ thanh toán AI theo yêu cầu: xóa trang tạm hoãn, test và plan riêng; bỏ định tuyến tài liệu, tham chiếu và hướng khôi phục. Route dự phòng chỉ giữ các trang chờ đã khai báo, URL không biết hiển thị không tìm thấy. Không có bảng/dependency riêng cần xóa; giữ nguồn nghiệp vụ và lịch sử Git.
- [x] Kiểm chứng phần gỡ tính năng: `next typegen`, TypeScript và lint route sửa đạt; đã dọn đúng file kiểu tự sinh còn trỏ tới trang bị xóa. Chrome đạt 8 kiểm tra: 3 URL không tồn tại, 4 trang chờ vẫn hoạt động và dashboard không có liên kết AI. Trang không tìm thấy được render; response dev streaming vẫn 200, không ghi nhận HTTP 404. 183 liên kết/anchor trong 12 file Markdown thay đổi hợp lệ; `git diff --check` đạt. Bằng chứng ở `outputs/plan-code-db-review/`; kiểm tra trình duyệt chỉ đọc, không tạo fixture hoặc sửa DB.
- [x] Thiết lập quy chuẩn lập/cập nhật plan tại README, dẫn chiếu bắt buộc từ `AGENTS.md`; áp dụng bố cục A/B, sơ đồ luồng và mô hình DB cho [báo cáo tuần](WEEKLY-REPORT-CHECKLIST.md). Chỉ sắp xếp tài liệu, không chốt thêm nghiệp vụ hoặc sửa ba rule kỹ thuật chung.
- [x] Thiết lập [quy trình duyệt ba rule kỹ thuật chung](../../AGENTS.md#quy-trình-duyệt-ba-rule-kỹ-thuật-chung): trình bày nội dung và tác động trước, chỉ sửa sau yêu cầu triển khai ở lượt tiếp theo. Lần này chỉ cập nhật quy trình trong `AGENTS.md` và liên kết theo dõi tại đây; không sửa ba rule hoặc mã ứng dụng/DB.
- [x] Bổ sung chuẩn Frontend toàn dự án: ẩn ID/metadata và giải thích kỹ thuật không giúp người dùng thao tác; ưu tiên tên/ngữ cảnh, chỉ hiện mã nghiệp vụ khi có giá trị sử dụng. Đây là cập nhật rule; chưa đồng nghĩa đã rà soát, sửa toàn bộ giao diện hiện có.
- [x] Đã áp dụng [quy chuẩn chú thích mã backend bằng tiếng Việt](../../.agents/rules/BACKEND-RULES.md#11-chú-thích-mã-nguồn-bằng-tiếng-việt).
- [x] Rà soát cả ba rule chung: Frontend giữ chuẩn giao diện và nguyên tắc trực quan toàn dự án; Backend giữ chuẩn server và kiểm tra đúng quyền từng hành động; Database giữ chuẩn thiết kế ổn định. Nghiệp vụ tách sang rule HR, phân quyền, workflow và tài khoản/profile/dashboard, đã đăng ký tại `AGENTS.md` và liên kết từ plan. Cả ba file giữ dưới giới hạn 12.000 ký tự. Đã kiểm tra 113 liên kết/anchor và `git diff --check`; bản trước chỉnh sửa lưu cục bộ trong `outputs/rule-cleanup/`. Lần rà soát này chỉ sửa tài liệu, không đổi mã ứng dụng hoặc DB.
