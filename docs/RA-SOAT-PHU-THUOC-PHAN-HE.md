# Rà soát phụ thuộc giữa các phân hệ SDG ERP

Ảnh chụp mã nguồn **trước khi tách** ngày **18/12/2026** · [Kết quả đối chiếu nhóm 13–16](#doi-chieu-13-16) · [Kế hoạch và tiêu chí kiểm tra](plans/MODULE-BOUNDARIES-CHECKLIST.md)

[Danh mục](#danh-muc) · [Vòng phụ thuộc](#vong) · [Ghi DB](#ghi) · [Đọc DB](#doc) · [SQL trực tiếp](#sql) · [Ngoài import](#khac) · [Chi tiết từng tham chiếu](#import) · [Cách rà](#pham-vi)

**31 tham chiếu ưu tiên tách**, 108 cần xem lại ranh giới, 242 thuộc các nhóm tích hợp cần đối chiếu. Đây là 381 khai báo tham chiếu chéo từ 149 tệp trong `src` theo cách phân nhóm bên dưới. Một hàm được dùng ở sáu tệp tính sáu lần. Số tham chiếu không đo số lỗi hoặc số lần chạy.

**Sau khi tách** · Các tên tệp, số dòng và thống kê bên dưới là mốc đối chiếu ban đầu. Tra [trạng thái hiện tại](plans/MODULE-BOUNDARIES-CHECKLIST.md) và [các điểm tích hợp](ARCHITECTURE.md#ranh-giới-phân-hệ-trong-một-ứng-dụng). Chẳng hạn, Kế hoạch năm hiện lấy `todayVietnam` từ [ngày dùng chung](../src/lib/shared/date.ts).

**3D và Tài sản** · Việc 3D tự viết luồng cấp phát là tình huống giả định cần tránh. Đường gọi thực tế đi qua [LocationAssets](../src/components/locations/LocationAssets.tsx) tới [assignAssetLocation của Tài sản](../src/actions/asset.ts). Đổi bàn đặt máy giữ nguyên người sử dụng.

**Cách đọc** · A là phụ thuộc có phần kỹ thuật nên tách trước. B là nơi đang trộn trách nhiệm hoặc cần xác minh cách tích hợp. C là đầu mối phối hợp, chưa kết luận vi phạm. Phân loại theo mục đích chính, mỗi tham chiếu vào một nhóm. Cột mã mở danh sách tệp và dòng. Khi mã thay đổi, tra lại theo tên hàm.

<a id="danh-muc"></a>

## Danh mục xử lý

| Mã | Mức | Nhóm | Số | Đề xuất khi xử lý |
| --- | --- | --- | --- | --- |
| [01](#nhom-01) | A | Ngày giờ và hiển thị hạn | 8 | Tách ngày Việt Nam và định dạng ngày. Giữ cách tính khấu hao ở Tài sản. |
| [02](#nhom-02) | A | Kiểm tra tệp, giới hạn, lỗi Công việc | 9 | Tách kiểm tra tệp và lỗi kỹ thuật. Nơi nhận quyết định hạn mức và định dạng được phép. |
| [04](#nhom-04) | A | Kế toán dùng xuất file, QR và URL Quy trình | 5 | Tách tiện ích Word, ảnh QR, PDF và dựng URL. Giữ địa chỉ hồ sơ và quy tắc ký của từng bên. |
| [06](#nhom-06) | A | Hiệu lực cây vị trí dùng hàm Tài sản | 2 | Đưa kiểm tra cây còn hiệu lực về Vị trí. Giữ điều kiện gán người và gán tài sản riêng. |
| [09](#nhom-09) | A | Dữ liệu biểu mẫu và kiểu nằm dưới giao diện | 7 | Đặt bộ chuyển đổi thuần và kiểu dữ liệu ở thư viện của chủ sở hữu. Tách phần chỉ phục vụ biểu mẫu. |
| [03](#nhom-03) | B | Đọc tệp, ZIP, chuyển PDF và giới hạn AI | 10 | Tách kiểm tra ZIP, đọc tệp và chuyển đổi. Phá vòng parser ↔ runtime trước. Giữ hạn mức AI riêng. |
| [05](#nhom-05) | B | Tiện ích ONLYOFFICE nằm chung với phiên chat | 7 | Tách ký, kiểm tra callback và giới hạn tải khỏi logic phiên chỉnh sửa tệp chat. Xác minh quyền riêng từng nguồn. |
| [07](#nhom-07) | B | Tìm người và phòng dùng quy ước phiếu việc | 2 | Kiểm tra bí danh hỗ trợ IT trước khi dùng cho tìm người duyệt. Chỉ chia sẻ phần chuẩn hóa từ khóa. |
| [08](#nhom-08) | B | Danh mục quyền Công việc và phiên đăng nhập | 16 | Công bố mã và hàm kiểm tra quyền qua tệp nhỏ. Phiên và danh mục quyền tránh kéo theo toàn bộ nghiệp vụ phiếu việc. |
| [10](#nhom-10) | B | Điều hướng Kế hoạch và Quy trình đặt tại Công việc | 13 | Đặt bộ dựng URL dưới phân hệ đích, dùng chung kiểm tra địa chỉ quay lại. Giữ bộ lọc, liên kết cũ và giới hạn chuyển hướng. |
| [11](#nhom-11) | B | Điều hướng, lỗi và breadcrumb ở giao diện riêng | 4 | Dùng thành phần điều hướng hoặc thông báo lỗi chung khi thực sự giống nhau. Giữ nội dung nghiệp vụ ở nơi gọi. |
| [12](#nhom-12) | B | Thông báo liên phân hệ đặt tại Công việc | 6 | Tách luồng đọc chuông theo tài khoản khỏi action Công việc. Từng bên giữ kiểm tra quyền và đường dẫn hồ sơ. |
| [13](#nhom-13) | B | Schema tài khoản ghép với hồ sơ nhân sự | 2 | Kiểm tra ranh giới schema tài khoản và hồ sơ. Cho phép ghép khi tạo tài khoản kèm nhân sự. |
| [14](#nhom-14) | B | Đường dẫn chuyên biệt tại đăng nhập, hồ sơ, vị trí | 4 | Giữ liên kết sâu hợp lệ qua đăng nhập. Xác minh liên kết HCNS cố định có cần thay bằng liên kết theo phòng. |
| [15](#nhom-15) | B | Vị trí hiểu thông báo lỗi Vật tư | 1 | Kiểm tra mã lỗi ràng buộc, để Vật tư công bố cách nhận diện lỗi thay vì để Vị trí hiểu chuỗi lỗi nội bộ. |
| [16](#nhom-16) | B | Thư viện máy chủ gọi ngược Server Action | 4 | Kiểm tra chiều gọi và xác thực khi AI gọi action. Giữ action nếu đã là đầu vào phù hợp, tránh vòng ngược về AI. |
| [17](#nhom-17) | B | Nghiệp vụ phụ thuộc cấu trúc hoặc xác nhận của chat | 15 | Giữ xác nhận của người dùng. Tách kiểu dữ liệu và kiểm tra phiên chat khỏi xử lý nghiệp vụ nếu đang trộn lẫn. |
| [18](#nhom-18) | B | AI chạm xử lý ghi hoặc kho tệp nghiệp vụ | 12 | Đối chiếu luồng AI với luồng nhập tay về quyền, kiểm tra dữ liệu, giao dịch, nhật ký và dọn tệp khi lỗi. |
| [19](#nhom-19) | B | AI biết cấu trúc bố trí 3D | 9 | Dùng đầu vào chỉnh vị trí do 3D công bố. Tránh nhân đôi quy tắc tọa độ hoặc kiểu nội bộ. |
| [20](#nhom-20) | B | AI biết cấu trúc sơ đồ Quy trình | 3 | Quy trình làm chủ kiểm tra sơ đồ. AI dùng dữ liệu đã công bố để tạo đề xuất. |
| [A](#nhom-A) | C | Gọi action của bên sở hữu | 25 | Kiểm tra action là điểm vào được hỗ trợ và kiểm tra quyền phía máy chủ. |
| [I](#nhom-I) | C | Cầu nối AI với nghiệp vụ | 94 | Xác nhận chức năng AI được gọi có hợp đồng rõ, dùng đúng phạm vi người dùng. |
| [N](#nhom-N) | C | Tra cứu, kiểm tra và dữ liệu nghiệp vụ | 37 | Kiểm tra chủ sở hữu của kiểu, nhãn và quy tắc. Ưu tiên tái dùng qua đầu vào đã xác định. |
| [P](#nhom-P) | C | Danh mục quyền và truy cập hệ thống | 29 | Đối chiếu danh mục quyền được phép dùng chung, không nhân bản mã quyền. |
| [S](#nhom-S) | C | Tổng hợp, menu, thông báo và báo cáo | 29 | Giữ các trang tổng hợp và điều phối đúng phạm vi tài khoản. Kiểm tra phụ thuộc ngược. |
| [U](#nhom-U) | C | Dùng lại giao diện nghiệp vụ | 28 | Giữ thành phần nghiệp vụ được phép nhúng. Chỉ chuyển phần trình bày trung tính sang giao diện chung. |

<a id="vong"></a>

## Vòng phụ thuộc theo tệp

Trong toàn bộ `src` có tám cụm tệp có đường tham chiếu quay lại điểm đầu. Chỉ một cụm có vòng ngay khi xét import giá trị tĩnh, thêm một cụm khi tính cả import động, sáu cụm còn lại cần tính cả kiểu. Cần ưu tiên vòng xử lý tệp AI để tránh phụ thuộc thứ tự khởi tạo. Kết quả tĩnh chưa chứng minh lỗi lúc chạy.

V = import hoặc xuất lại giá trị, có thể kèm kiểu. T = khai báo chỉ kiểu tường minh. D = import động.

| Cụm | Cần tính đến | Nơi gọi | Đích | Loại |
| --- | --- | --- | --- | --- |
| 1 | Kiểu | [`src/lib/account-session.ts:3`](../src/lib/account-session.ts#L3) | `src/lib/role-catalog.ts` | V |
| 1 | Kiểu | [`src/lib/account-session.ts:4`](../src/lib/account-session.ts#L4) | `src/lib/auth.ts` | T |
| 1 | Kiểu | [`src/lib/auth.ts:1`](../src/lib/auth.ts#L1) | `src/lib/session-token.ts` | V |
| 1 | Kiểu | [`src/lib/auth.ts:2`](../src/lib/auth.ts#L2) | `src/lib/session-token.ts` | V |
| 1 | Kiểu | [`src/lib/auth.ts:8`](../src/lib/auth.ts#L8) | `src/lib/role-catalog.ts` | T |
| 1 | Kiểu | [`src/lib/auth.ts:10`](../src/lib/auth.ts#L10) | `src/lib/role-catalog.ts` | T |
| 1 | Kiểu | [`src/lib/auth.ts:12`](../src/lib/auth.ts#L12) | `src/lib/role-catalog.ts` | T |
| 1 | Kiểu | [`src/lib/auth.ts:13`](../src/lib/auth.ts#L13) | `src/lib/role-catalog.ts` | T |
| 1 | Kiểu | [`src/lib/auth.ts:38`](../src/lib/auth.ts#L38) | `src/lib/account-session.ts` | D |
| 1 | Kiểu | [`src/lib/role-catalog.ts:2`](../src/lib/role-catalog.ts#L2) | `src/lib/auth.ts` | T |
| 1 | Kiểu | [`src/lib/session-token.ts:2`](../src/lib/session-token.ts#L2) | `src/lib/auth.ts` | T |
| 2 | Kiểu | [`src/lib/validations/workflow.ts:2`](../src/lib/validations/workflow.ts#L2) | `src/lib/workflow-diagram.ts` | V |
| 2 | Kiểu | [`src/lib/workflow-diagram-layout.ts:1`](../src/lib/workflow-diagram-layout.ts#L1) | `src/lib/workflow-diagram.ts` | T |
| 2 | Kiểu | [`src/lib/workflow-diagram.ts:3`](../src/lib/workflow-diagram.ts#L3) | `src/lib/workflow-parallel.ts` | V |
| 2 | Kiểu | [`src/lib/workflow-diagram.ts:4`](../src/lib/workflow-diagram.ts#L4) | `src/lib/validations/workflow.ts` | T |
| 2 | Kiểu | [`src/lib/workflow-diagram.ts:5`](../src/lib/workflow-diagram.ts#L5) | `src/lib/workflow-diagram-layout.ts` | V |
| 2 | Kiểu | [`src/lib/workflow-parallel.ts:1`](../src/lib/workflow-parallel.ts#L1) | `src/lib/workflow-diagram.ts` | T |
| 3 | Kiểu | [`src/lib/ai-chat.ts:1`](../src/lib/ai-chat.ts#L1) | `src/lib/ai-extension.ts` | V |
| 3 | Kiểu | [`src/lib/ai-extension.ts:5`](../src/lib/ai-extension.ts#L5) | `src/lib/ai-chat.ts` | T |
| 4 | Giá trị | [`src/lib/ai-attachment-parser.ts:2`](../src/lib/ai-attachment-parser.ts#L2) | `src/lib/ai-document-runtime.ts` | V |
| 4 | Giá trị | [`src/lib/ai-document-runtime.ts:18`](../src/lib/ai-document-runtime.ts#L18) | `src/lib/ai-attachment-parser.ts` | V |
| 5 | Động | [`src/actions/ai-governance.ts:2`](../src/actions/ai-governance.ts#L2) | `src/lib/ai-admin-extension-confirmation.ts` | V |
| 5 | Động | [`src/lib/ai-admin-extension-confirmation.ts:5`](../src/lib/ai-admin-extension-confirmation.ts#L5) | `src/lib/ai-chat-server.ts` | V |
| 5 | Động | [`src/lib/ai-admin-extension-server.ts:19`](../src/lib/ai-admin-extension-server.ts#L19) | `src/actions/ai-governance.ts` | V |
| 5 | Động | [`src/lib/ai-chat-server.ts:2`](../src/lib/ai-chat-server.ts#L2) | `src/lib/ai-extension-server.ts` | V |
| 5 | Động | [`src/lib/ai-extension-server.ts:7`](../src/lib/ai-extension-server.ts#L7) | `src/lib/ai-admin-extension-server.ts` | D |
| 6 | Kiểu | [`src/lib/ai-inventory-receipt.ts:4`](../src/lib/ai-inventory-receipt.ts#L4) | `src/lib/ai-work.ts` | V |
| 6 | Kiểu | [`src/lib/ai-inventory-receipt.ts:5`](../src/lib/ai-inventory-receipt.ts#L5) | `src/lib/ai-work.ts` | T |
| 6 | Kiểu | [`src/lib/ai-work.ts:2`](../src/lib/ai-work.ts#L2) | `src/lib/ai-inventory-receipt.ts` | T |
| 7 | Kiểu | [`src/lib/ai-inventory-tools.ts:4`](../src/lib/ai-inventory-tools.ts#L4) | `src/lib/ai-pilot-tools.ts` | T |
| 7 | Kiểu | [`src/lib/ai-pilot-tools.ts:7`](../src/lib/ai-pilot-tools.ts#L7) | `src/lib/ai-inventory-tools.ts` | T |
| 8 | Kiểu | [`src/components/departments/DepartmentManager.tsx:5`](../src/components/departments/DepartmentManager.tsx#L5) | `src/components/departments/OrganizationChart.tsx` | V |
| 8 | Kiểu | [`src/components/departments/OrganizationChart.tsx:5`](../src/components/departments/OrganizationChart.tsx#L5) | `src/components/departments/DepartmentManager.tsx` | T |

### 19 cặp nhóm gọi hai chiều

Chỉ xét tham chiếu giữa các nhóm trong danh mục, bỏ khai báo chỉ kiểu. Hai chiều ở các tệp khác nhau có thể vẫn không tạo vòng ở cấp tệp.

| Bên A | Bên B | A → B | B → A |
| --- | --- | --- | --- |
| 3D | VTri | 7 | 1 |
| AI | CV | 28 | 2 |
| AI | KH | 11 | 4 |
| AI | KT | 18 | 9 |
| AI | PQ | 9 | 2 |
| AI | QT | 17 | 5 |
| AI | TH | 1 | 6 |
| AI | TK | 2 | 1 |
| AI | TL | 11 | 5 |
| CV | KH | 5 | 5 |
| CV | KT | 1 | 5 |
| CV | PQ | 2 | 5 |
| CV | QT | 1 | 4 |
| CV | TB | 1 | 2 |
| NS | TK | 3 | 2 |
| NS | VTri | 8 | 1 |
| TS | VT | 2 | 1 |
| TS | VTri | 7 | 3 |
| VT | VTri | 1 | 1 |

<a id="ghi"></a>

## 30 lệnh ghi trực tiếp khác nhóm sở hữu dự kiến

Đây là danh sách kiểm soát độc lập với import. Ưu tiên so đường ghi từ AI với luồng gốc, nhất là ba lệnh tạo loại, mặt hàng và giao dịch Vật tư trong cùng thao tác. Kiểm tra chiều ngược khi Quy trình sửa tin nhắn AI. Chín lệnh ghi thông báo theo tài khoản là một trường hợp dùng chung có chủ đích. Giữ giao dịch liên bảng khi nghỉ việc, gắn quyền hoặc đổi vị trí. Chưa kết luận có lỗi phân quyền.

| Nơi ghi | Từ → chủ dữ liệu | Bảng | Lệnh |
| --- | --- | --- | --- |
| [`src/actions/account.ts:188`](../src/actions/account.ts#L188) | TK → PQ | `phan_quyen.tai_khoan_vai_tro` | deleteMany |
| [`src/actions/account.ts:192`](../src/actions/account.ts#L192) | TK → PQ | `phan_quyen.tai_khoan_vai_tro` | createMany |
| [`src/actions/ai-governance.ts:99`](../src/actions/ai-governance.ts#L99) | AI → TK | `chung.tai_khoan` | update |
| [`src/actions/ai-inventory-receipt.ts:97`](../src/actions/ai-inventory-receipt.ts#L97) | AI → VT | `vat_tu.loai_vat_tu` | create |
| [`src/actions/ai-inventory-receipt.ts:105`](../src/actions/ai-inventory-receipt.ts#L105) | AI → VT | `vat_tu.mat_hang_vat_tu` | create |
| [`src/actions/ai-inventory-receipt.ts:110`](../src/actions/ai-inventory-receipt.ts#L110) | AI → VT | `vat_tu.giao_dich_vat_tu` | create |
| [`src/actions/ai-library.ts:240`](../src/actions/ai-library.ts#L240) | AI → TL | `chung.tai_lieu` | create |
| [`src/actions/ai-work.ts:117`](../src/actions/ai-work.ts#L117) | AI → TS | `tai_san.loai_tai_san` | update |
| [`src/actions/contract-review.ts:193`](../src/actions/contract-review.ts#L193) | HD → TB | `cong_viec.thong_bao_cong_viec` | deleteMany |
| [`src/actions/contract-review.ts:194`](../src/actions/contract-review.ts#L194) | HD → TB | `cong_viec.thong_bao_cong_viec` | createMany |
| [`src/actions/profile.ts:132`](../src/actions/profile.ts#L132) | CN → NS | `chung.nhan_su` | update |
| [`src/actions/profile.ts:191`](../src/actions/profile.ts#L191) | CN → TK | `chung.tai_khoan` | update |
| [`src/actions/profile.ts:266`](../src/actions/profile.ts#L266) | CN → NS | `chung.nhan_su` | update |
| [`src/actions/profile.ts:301`](../src/actions/profile.ts#L301) | CN → TK | `chung.tai_khoan` | update |
| [`src/actions/role.ts:433`](../src/actions/role.ts#L433) | PQ → TK | `chung.tai_khoan` | update |
| [`src/actions/support-task.ts:679`](../src/actions/support-task.ts#L679) | CV → TB | `cong_viec.thong_bao_cong_viec` | createMany |
| [`src/actions/support-task.ts:1412`](../src/actions/support-task.ts#L1412) | CV → TB | `cong_viec.thong_bao_cong_viec` | updateMany |
| [`src/actions/workflow.ts:145`](../src/actions/workflow.ts#L145) | QT → TB | `cong_viec.thong_bao_cong_viec` | createMany |
| [`src/actions/workflow.ts:1216`](../src/actions/workflow.ts#L1216) | QT → AI | `ai.tin_nhan_ai` | update |
| [`src/lib/account-defaults.ts:9`](../src/lib/account-defaults.ts#L9) | TK → PQ | `phan_quyen.vai_tro` | upsert |
| [`src/lib/ai-payment-confirmation.ts:95`](../src/lib/ai-payment-confirmation.ts#L95) | AI → KT | `ke_toan.tep_de_nghi_ke_toan` | create |
| [`src/lib/annual-plan-mutations.ts:97`](../src/lib/annual-plan-mutations.ts#L97) | KH → TB | `cong_viec.thong_bao_cong_viec` | createMany |
| [`src/lib/annual-plan-mutations.ts:463`](../src/lib/annual-plan-mutations.ts#L463) | KH → TB | `cong_viec.thong_bao_cong_viec` | createMany |
| [`src/lib/hr-mutations.ts:109`](../src/lib/hr-mutations.ts#L109) | NS → TK | `chung.tai_khoan` | create |
| [`src/lib/hr-mutations.ts:169`](../src/lib/hr-mutations.ts#L169) | NS → TK | `chung.tai_khoan` | updateMany |
| [`src/lib/location-delete.ts:77`](../src/lib/location-delete.ts#L77) | VTri → NS | `chung.nhan_su` | updateMany |
| [`src/lib/office-placement-mutation.ts:114`](../src/lib/office-placement-mutation.ts#L114) | 3D → VTri | `chung.vi_tri` | update |
| [`src/lib/office-placement-mutation.ts:116`](../src/lib/office-placement-mutation.ts#L116) | 3D → VTri | `chung.vi_tri` | create |
| [`src/lib/payment-request-notification.ts:58`](../src/lib/payment-request-notification.ts#L58) | KT → TB | `cong_viec.thong_bao_cong_viec` | deleteMany |
| [`src/lib/payment-request-notification.ts:66`](../src/lib/payment-request-notification.ts#L66) | KT → TB | `cong_viec.thong_bao_cong_viec` | createMany |

<a id="doc"></a>

## 263 lệnh đọc trực tiếp khác nhóm sở hữu dự kiến

Gộp theo tệp và bảng. Đọc dữ liệu nền như nhân sự và tài khoản là nhu cầu bình thường. Đối chiếu phạm vi công ty và quyền tại điểm vào trước khi đề nghị thay đổi.

| Tệp và dòng đầu | Từ → chủ dữ liệu | Bảng | Các dòng |
| --- | --- | --- | --- |
| [`src/actions/account.ts:122`](../src/actions/account.ts#L122) | TK → NS | `chung.nhan_su` | 122, 142 |
| [`src/actions/accounting-sop.ts:65`](../src/actions/accounting-sop.ts#L65) | KT → TK | `chung.tai_khoan` | 65, 77 |
| [`src/actions/ai-assets-confirm.ts:87`](../src/actions/ai-assets-confirm.ts#L87) | AI → TS | `tai_san.tai_san` | 87 |
| [`src/actions/ai-governance.ts:38`](../src/actions/ai-governance.ts#L38) | AI → TK | `chung.tai_khoan` | 38, 97, 110 |
| [`src/actions/ai-hr-read.ts:78`](../src/actions/ai-hr-read.ts#L78) | AI → NS | `chung.nhan_su` | 78, 79, 84, 92, 103, 227, 250 |
| [`src/actions/ai-hr-read.ts:69`](../src/actions/ai-hr-read.ts#L69) | AI → NS | `chung.phong_ban` | 69, 123, 127, 145, 153 |
| [`src/actions/ai-hr-read.ts:213`](../src/actions/ai-hr-read.ts#L213) | AI → PQ | `phan_quyen.vai_tro` | 213 |
| [`src/actions/ai-hr-read.ts:104`](../src/actions/ai-hr-read.ts#L104) | AI → VTri | `chung.vi_tri` | 104 |
| [`src/actions/ai-hr-write.ts:87`](../src/actions/ai-hr-write.ts#L87) | AI → NS | `chung.nhan_su` | 87, 105, 312, 374 |
| [`src/actions/ai-hr-write.ts:78`](../src/actions/ai-hr-write.ts#L78) | AI → NS | `chung.phong_ban` | 78, 144, 363 |
| [`src/actions/ai-hr-write.ts:253`](../src/actions/ai-hr-write.ts#L253) | AI → TK | `chung.tai_khoan` | 253 |
| [`src/actions/ai-hr-write.ts:232`](../src/actions/ai-hr-write.ts#L232) | AI → PQ | `phan_quyen.vai_tro` | 232, 240 |
| [`src/actions/ai-hr-write.ts:95`](../src/actions/ai-hr-write.ts#L95) | AI → VTri | `chung.vi_tri` | 95 |
| [`src/actions/ai-inventory-receipt.ts:78`](../src/actions/ai-inventory-receipt.ts#L78) | AI → VT | `vat_tu.giao_dich_vat_tu` | 78 |
| [`src/actions/ai-inventory-receipt.ts:41`](../src/actions/ai-inventory-receipt.ts#L41) | AI → VT | `vat_tu.loai_vat_tu` | 41 |
| [`src/actions/ai-inventory-receipt.ts:45`](../src/actions/ai-inventory-receipt.ts#L45) | AI → VT | `vat_tu.mat_hang_vat_tu` | 45, 102 |
| [`src/actions/ai-inventory-receipt.ts:42`](../src/actions/ai-inventory-receipt.ts#L42) | AI → VTri | `chung.vi_tri` | 42 |
| [`src/actions/ai-inventory.ts:91`](../src/actions/ai-inventory.ts#L91) | AI → VT | `vat_tu.giao_dich_vat_tu` | 91, 93, 127 |
| [`src/actions/ai-library-extension.ts:120`](../src/actions/ai-library-extension.ts#L120) | AI → TL | `chung.tai_lieu` | 120, 219, 238, 254 |
| [`src/actions/ai-library.ts:83`](../src/actions/ai-library.ts#L83) | AI → TL | `chung.tai_lieu` | 83, 135, 264 |
| [`src/actions/ai-support-task.ts:121`](../src/actions/ai-support-task.ts#L121) | AI → TK | `chung.tai_khoan` | 121 |
| [`src/actions/ai-work.ts:39`](../src/actions/ai-work.ts#L39) | AI → TS | `tai_san.loai_tai_san` | 39 |
| [`src/actions/ai-workflow.ts:195`](../src/actions/ai-workflow.ts#L195) | AI → QT | `quy_trinh.ho_so_quy_trinh` | 195, 198, 270 |
| [`src/actions/ai-workflow.ts:133`](../src/actions/ai-workflow.ts#L133) | AI → QT | `quy_trinh.mau_quy_trinh` | 133, 136, 205, 227, 244, 278 |
| [`src/actions/ai-workflow.ts:168`](../src/actions/ai-workflow.ts#L168) | AI → NS | `chung.nhan_su` | 168, 174, 262, 320 |
| [`src/actions/ai-workflow.ts:150`](../src/actions/ai-workflow.ts#L150) | AI → NS | `chung.phong_ban` | 150 |
| [`src/actions/ai.ts:139`](../src/actions/ai.ts#L139) | AI → TK | `chung.tai_khoan` | 139 |
| [`src/actions/ai.ts:299`](../src/actions/ai.ts#L299) | AI → TS | `tai_san.tai_san` | 299, 300 |
| [`src/actions/ai.ts:240`](../src/actions/ai.ts#L240) | AI → VTri | `chung.vi_tri` | 240 |
| [`src/actions/annual-plan.ts:274`](../src/actions/annual-plan.ts#L274) | KH → QT | `quy_trinh.mau_quy_trinh` | 274 |
| [`src/actions/annual-plan.ts:295`](../src/actions/annual-plan.ts#L295) | KH → NS | `chung.nhan_su` | 295 |
| [`src/actions/annual-plan.ts:363`](../src/actions/annual-plan.ts#L363) | KH → TL | `chung.tai_lieu` | 363 |
| [`src/actions/asset.ts:70`](../src/actions/asset.ts#L70) | TS → NS | `chung.nhan_su` | 70, 91, 125 |
| [`src/actions/asset.ts:92`](../src/actions/asset.ts#L92) | TS → NS | `chung.phong_ban` | 92, 126 |
| [`src/actions/asset.ts:71`](../src/actions/asset.ts#L71) | TS → VTri | `chung.vi_tri` | 71, 93, 94, 179, 207 |
| [`src/actions/auth.ts:40`](../src/actions/auth.ts#L40) | Core → TK | `chung.tai_khoan` | 40 |
| [`src/actions/contract-ai.ts:50`](../src/actions/contract-ai.ts#L50) | HD → AI | `ai.cau_hinh_tac_vu_ai` | 50 |
| [`src/actions/contract-files.ts:37`](../src/actions/contract-files.ts#L37) | HD → TL | `chung.tai_lieu` | 37 |
| [`src/actions/employee.ts:65`](../src/actions/employee.ts#L65) | NS → VTri | `chung.vi_tri` | 65, 101 |
| [`src/actions/inventory.ts:49`](../src/actions/inventory.ts#L49) | VT → NS | `chung.nhan_su` | 49 |
| [`src/actions/inventory.ts:48`](../src/actions/inventory.ts#L48) | VT → NS | `chung.phong_ban` | 48, 116 |
| [`src/actions/inventory.ts:47`](../src/actions/inventory.ts#L47) | VT → VTri | `chung.vi_tri` | 47, 89 |
| [`src/actions/location.ts:279`](../src/actions/location.ts#L279) | VTri → VT | `vat_tu.giao_dich_vat_tu` | 279 |
| [`src/actions/location.ts:58`](../src/actions/location.ts#L58) | VTri → NS | `chung.nhan_su` | 58, 201, 286, 288 |
| [`src/actions/location.ts:219`](../src/actions/location.ts#L219) | VTri → TS | `tai_san.tai_san` | 219, 280 |
| [`src/actions/office-building.ts:70`](../src/actions/office-building.ts#L70) | 3D → TS | `tai_san.loai_tai_san` | 70 |
| [`src/actions/office-building.ts:48`](../src/actions/office-building.ts#L48) | 3D → NS | `chung.nhan_su` | 48 |
| [`src/actions/office-building.ts:63`](../src/actions/office-building.ts#L63) | 3D → TS | `tai_san.tai_san` | 63 |
| [`src/actions/office-building.ts:24`](../src/actions/office-building.ts#L24) | 3D → VTri | `chung.vi_tri` | 24 |
| [`src/actions/office-room-link.ts:17`](../src/actions/office-room-link.ts#L17) | 3D → VTri | `chung.vi_tri` | 17 |
| [`src/actions/payment-request.ts:90`](../src/actions/payment-request.ts#L90) | KT → QT | `quy_trinh.ho_so_quy_trinh` | 90, 217, 399 |
| [`src/actions/profile.ts:71`](../src/actions/profile.ts#L71) | CN → NS | `chung.nhan_su` | 71 |
| [`src/actions/profile.ts:28`](../src/actions/profile.ts#L28) | CN → TK | `chung.tai_khoan` | 28, 92 |
| [`src/actions/role.ts:40`](../src/actions/role.ts#L40) | PQ → TK | `chung.tai_khoan` | 40, 404 |
| [`src/actions/support-task.ts:1329`](../src/actions/support-task.ts#L1329) | CV → KT | `ke_toan.de_nghi_ke_toan` | 1329 |
| [`src/actions/support-task.ts:1326`](../src/actions/support-task.ts#L1326) | CV → QT | `quy_trinh.ho_so_quy_trinh` | 1326, 1346 |
| [`src/actions/support-task.ts:1328`](../src/actions/support-task.ts#L1328) | CV → KH | `cong_viec.ke_hoach_nam` | 1328 |
| [`src/actions/support-task.ts:1327`](../src/actions/support-task.ts#L1327) | CV → KH | `cong_viec.muc_ke_hoach` | 1327 |
| [`src/actions/support-task.ts:148`](../src/actions/support-task.ts#L148) | CV → NS | `chung.nhan_su` | 148, 325, 585 |
| [`src/actions/support-task.ts:161`](../src/actions/support-task.ts#L161) | CV → NS | `chung.phong_ban` | 161 |
| [`src/actions/support-task.ts:172`](../src/actions/support-task.ts#L172) | CV → TK | `chung.tai_khoan` | 172, 177, 181, 185, 650, 665 |
| [`src/actions/support-task.ts:1237`](../src/actions/support-task.ts#L1237) | CV → TB | `cong_viec.thong_bao_cong_viec` | 1237, 1254, 1255, 1270, 1315, 1320, 1330, 1331, 1334, 1350, 1408 |
| [`src/actions/workflow.ts:244`](../src/actions/workflow.ts#L244) | QT → NS | `chung.nhan_su` | 244, 316 |
| [`src/actions/workflow.ts:253`](../src/actions/workflow.ts#L253) | QT → NS | `chung.phong_ban` | 253, 309, 709 |
| [`src/actions/workflow.ts:140`](../src/actions/workflow.ts#L140) | QT → TK | `chung.tai_khoan` | 140 |
| [`src/actions/workflow.ts:1170`](../src/actions/workflow.ts#L1170) | QT → AI | `ai.tin_nhan_ai` | 1170, 1182 |
| [`src/app/(dashboard)/accounts/page.tsx:16`](../src/app/%28dashboard%29/accounts/page.tsx#L16) | TK → NS | `chung.nhan_su` | 16 |
| [`src/app/(dashboard)/accounts/page.tsx:21`](../src/app/%28dashboard%29/accounts/page.tsx#L21) | TK → PQ | `phan_quyen.vai_tro` | 21 |
| [`src/app/(dashboard)/asset-management/page.tsx:21`](../src/app/%28dashboard%29/asset-management/page.tsx#L21) | TS → VT | `vat_tu.mat_hang_vat_tu` | 21, 22 |
| [`src/app/(dashboard)/asset-management/page.tsx:23`](../src/app/%28dashboard%29/asset-management/page.tsx#L23) | TS → TL | `chung.tai_lieu` | 23 |
| [`src/app/(dashboard)/employees/page.tsx:81`](../src/app/%28dashboard%29/employees/page.tsx#L81) | NS → TK | `chung.tai_khoan` | 81 |
| [`src/app/(dashboard)/employees/page.tsx:74`](../src/app/%28dashboard%29/employees/page.tsx#L74) | NS → PQ | `phan_quyen.vai_tro` | 74 |
| [`src/app/(dashboard)/system/page.tsx:36`](../src/app/%28dashboard%29/system/page.tsx#L36) | TH → TK | `chung.tai_khoan` | 36 |
| [`src/app/(dashboard)/system/page.tsx:37`](../src/app/%28dashboard%29/system/page.tsx#L37) | TH → PQ | `phan_quyen.vai_tro` | 37 |
| [`src/app/(dashboard)/system/page.tsx:38`](../src/app/%28dashboard%29/system/page.tsx#L38) | TH → VTri | `chung.vi_tri` | 38 |
| [`src/app/media/avatar/[file]/route.ts:16`](../src/app/media/avatar/%5Bfile%5D/route.ts#L16) | CN → NS | `chung.nhan_su` | 16 |
| [`src/lib/account-session.ts:10`](../src/lib/account-session.ts#L10) | Core → TK | `chung.tai_khoan` | 10 |
| [`src/lib/ai-admin-extension-server.ts:107`](../src/lib/ai-admin-extension-server.ts#L107) | AI → TK | `chung.tai_khoan` | 107, 168, 354 |
| [`src/lib/ai-admin-extension-server.ts:346`](../src/lib/ai-admin-extension-server.ts#L346) | AI → TB | `cong_viec.thong_bao_cong_viec` | 346 |
| [`src/lib/ai-admin-extension-server.ts:122`](../src/lib/ai-admin-extension-server.ts#L122) | AI → PQ | `phan_quyen.vai_tro` | 122, 200, 226, 252, 351 |
| [`src/lib/ai-asset-extension-server.ts:169`](../src/lib/ai-asset-extension-server.ts#L169) | AI → TS | `tai_san.loai_tai_san` | 169 |
| [`src/lib/ai-asset-extension-server.ts:170`](../src/lib/ai-asset-extension-server.ts#L170) | AI → VT | `vat_tu.loai_vat_tu` | 170 |
| [`src/lib/ai-asset-extension-server.ts:116`](../src/lib/ai-asset-extension-server.ts#L116) | AI → NS | `chung.nhan_su` | 116 |
| [`src/lib/ai-asset-extension-server.ts:110`](../src/lib/ai-asset-extension-server.ts#L110) | AI → NS | `chung.phong_ban` | 110 |
| [`src/lib/ai-asset-extension-server.ts:68`](../src/lib/ai-asset-extension-server.ts#L68) | AI → TS | `tai_san.tai_san` | 68, 96 |
| [`src/lib/ai-asset-extension-server.ts:263`](../src/lib/ai-asset-extension-server.ts#L263) | AI → 3D | `khong_gian_3d.vat_the_3d` | 263 |
| [`src/lib/ai-asset-extension-server.ts:104`](../src/lib/ai-asset-extension-server.ts#L104) | AI → VTri | `chung.vi_tri` | 104, 222 |
| [`src/lib/ai-chat-server.ts:125`](../src/lib/ai-chat-server.ts#L125) | AI → CV | `cong_viec.cong_viec_ho_tro` | 125 |
| [`src/lib/ai-chat-server.ts:165`](../src/lib/ai-chat-server.ts#L165) | AI → QT | `quy_trinh.ho_so_quy_trinh` | 165 |
| [`src/lib/ai-chat-server.ts:183`](../src/lib/ai-chat-server.ts#L183) | AI → TS | `tai_san.loai_tai_san` | 183 |
| [`src/lib/ai-chat-server.ts:188`](../src/lib/ai-chat-server.ts#L188) | AI → VT | `vat_tu.loai_vat_tu` | 188 |
| [`src/lib/ai-chat-server.ts:187`](../src/lib/ai-chat-server.ts#L187) | AI → VT | `vat_tu.mat_hang_vat_tu` | 187 |
| [`src/lib/ai-chat-server.ts:168`](../src/lib/ai-chat-server.ts#L168) | AI → QT | `quy_trinh.mau_quy_trinh` | 168 |
| [`src/lib/ai-chat-server.ts:185`](../src/lib/ai-chat-server.ts#L185) | AI → NS | `chung.nhan_su` | 185 |
| [`src/lib/ai-chat-server.ts:184`](../src/lib/ai-chat-server.ts#L184) | AI → NS | `chung.phong_ban` | 184 |
| [`src/lib/ai-chat-server.ts:141`](../src/lib/ai-chat-server.ts#L141) | AI → TL | `chung.tai_lieu` | 141 |
| [`src/lib/ai-chat-server.ts:180`](../src/lib/ai-chat-server.ts#L180) | AI → TS | `tai_san.tai_san` | 180 |
| [`src/lib/ai-chat-server.ts:182`](../src/lib/ai-chat-server.ts#L182) | AI → VTri | `chung.vi_tri` | 182 |
| [`src/lib/ai-connection.ts:12`](../src/lib/ai-connection.ts#L12) | AI → TK | `chung.tai_khoan` | 12 |
| [`src/lib/ai-desk-inbox.ts:47`](../src/lib/ai-desk-inbox.ts#L47) | AI → CV | `cong_viec.cong_viec_ho_tro` | 47, 48 |
| [`src/lib/ai-desk-inbox.ts:116`](../src/lib/ai-desk-inbox.ts#L116) | AI → KT | `ke_toan.de_nghi_ke_toan` | 116, 117 |
| [`src/lib/ai-desk-inbox.ts:69`](../src/lib/ai-desk-inbox.ts#L69) | AI → QT | `quy_trinh.ho_so_quy_trinh` | 69, 70 |
| [`src/lib/ai-desk-inbox.ts:91`](../src/lib/ai-desk-inbox.ts#L91) | AI → KH | `cong_viec.muc_ke_hoach` | 91, 92 |
| [`src/lib/ai-desk-server.ts:373`](../src/lib/ai-desk-server.ts#L373) | AI → CV | `cong_viec.cong_viec_ho_tro` | 373 |
| [`src/lib/ai-desk-server.ts:385`](../src/lib/ai-desk-server.ts#L385) | AI → KT | `ke_toan.de_nghi_ke_toan` | 385 |
| [`src/lib/ai-desk-server.ts:379`](../src/lib/ai-desk-server.ts#L379) | AI → QT | `quy_trinh.ho_so_quy_trinh` | 379 |
| [`src/lib/ai-desk-server.ts:168`](../src/lib/ai-desk-server.ts#L168) | AI → KH | `cong_viec.ke_hoach_nam` | 168, 169, 406 |
| [`src/lib/ai-desk-server.ts:395`](../src/lib/ai-desk-server.ts#L395) | AI → KH | `cong_viec.muc_ke_hoach` | 395, 426 |
| [`src/lib/ai-desk-server.ts:419`](../src/lib/ai-desk-server.ts#L419) | AI → NS | `chung.nhan_su` | 419 |
| [`src/lib/ai-library-extension-server.ts:56`](../src/lib/ai-library-extension-server.ts#L56) | AI → TL | `chung.tai_lieu` | 56, 81, 131 |
| [`src/lib/ai-model-call.ts:64`](../src/lib/ai-model-call.ts#L64) | AI → TK | `chung.tai_khoan` | 64 |
| [`src/lib/ai-payment-confirmation.ts:114`](../src/lib/ai-payment-confirmation.ts#L114) | AI → KT | `ke_toan.tep_de_nghi_ke_toan` | 114 |
| [`src/lib/ai-payment-server.ts:90`](../src/lib/ai-payment-server.ts#L90) | AI → KT | `ke_toan.de_nghi_ke_toan` | 90, 150, 174, 251 |
| [`src/lib/ai-payment-server.ts:187`](../src/lib/ai-payment-server.ts#L187) | AI → KT | `ke_toan.sop_ke_toan` | 187, 207, 258 |
| [`src/lib/annual-linked-workflows.ts:42`](../src/lib/annual-linked-workflows.ts#L42) | KH → QT | `quy_trinh.ho_so_quy_trinh` | 42 |
| [`src/lib/annual-plan-access.ts:30`](../src/lib/annual-plan-access.ts#L30) | KH → NS | `chung.phong_ban` | 30 |
| [`src/lib/annual-plan-mutations.ts:612`](../src/lib/annual-plan-mutations.ts#L612) | KH → QT | `quy_trinh.mau_quy_trinh` | 612 |
| [`src/lib/annual-plan-mutations.ts:163`](../src/lib/annual-plan-mutations.ts#L163) | KH → NS | `chung.nhan_su` | 163, 408, 780 |
| [`src/lib/annual-plan-mutations.ts:174`](../src/lib/annual-plan-mutations.ts#L174) | KH → TK | `chung.tai_khoan` | 174 |
| [`src/lib/asset-mutations.ts:110`](../src/lib/asset-mutations.ts#L110) | TS → NS | `chung.nhan_su` | 110 |
| [`src/lib/asset-mutations.ts:117`](../src/lib/asset-mutations.ts#L117) | TS → NS | `chung.phong_ban` | 117 |
| [`src/lib/asset-mutations.ts:126`](../src/lib/asset-mutations.ts#L126) | TS → VTri | `chung.vi_tri` | 126 |
| [`src/lib/contract-approval.ts:52`](../src/lib/contract-approval.ts#L52) | HD → TK | `chung.tai_khoan` | 52, 65, 78, 139 |
| [`src/lib/contract-files.ts:106`](../src/lib/contract-files.ts#L106) | HD → TL | `chung.tai_lieu` | 106 |
| [`src/lib/dashboard-inbox.ts:136`](../src/lib/dashboard-inbox.ts#L136) | TH → CV | `cong_viec.cong_viec_ho_tro` | 136, 157, 159 |
| [`src/lib/dashboard-inbox.ts:138`](../src/lib/dashboard-inbox.ts#L138) | TH → KT | `ke_toan.de_nghi_ke_toan` | 138, 163 |
| [`src/lib/dashboard-inbox.ts:137`](../src/lib/dashboard-inbox.ts#L137) | TH → QT | `quy_trinh.ho_so_quy_trinh` | 137, 162 |
| [`src/lib/dashboard-inbox.ts:121`](../src/lib/dashboard-inbox.ts#L121) | TH → HD | `hop_dong.hop_dong` | 121 |
| [`src/lib/hr-mutations.ts:351`](../src/lib/hr-mutations.ts#L351) | NS → VT | `vat_tu.giao_dich_vat_tu` | 351 |
| [`src/lib/hr-mutations.ts:350`](../src/lib/hr-mutations.ts#L350) | NS → VT | `vat_tu.mat_hang_vat_tu` | 350 |
| [`src/lib/hr-mutations.ts:145`](../src/lib/hr-mutations.ts#L145) | NS → TK | `chung.tai_khoan` | 145, 157, 162 |
| [`src/lib/hr-mutations.ts:354`](../src/lib/hr-mutations.ts#L354) | NS → TS | `tai_san.tai_san` | 354 |
| [`src/lib/hr-mutations.ts:68`](../src/lib/hr-mutations.ts#L68) | NS → VTri | `chung.vi_tri` | 68, 236 |
| [`src/lib/location-delete.ts:45`](../src/lib/location-delete.ts#L45) | VTri → VT | `vat_tu.giao_dich_vat_tu` | 45 |
| [`src/lib/location-delete.ts:60`](../src/lib/location-delete.ts#L60) | VTri → NS | `chung.nhan_su` | 60 |
| [`src/lib/location-delete.ts:50`](../src/lib/location-delete.ts#L50) | VTri → TS | `tai_san.tai_san` | 50 |
| [`src/lib/office-placement-mutation.ts:21`](../src/lib/office-placement-mutation.ts#L21) | 3D → VTri | `chung.vi_tri` | 21 |
| [`src/lib/office-room-link-mutation.ts:27`](../src/lib/office-room-link-mutation.ts#L27) | 3D → VTri | `chung.vi_tri` | 27 |
| [`src/lib/payment-request-notification.ts:41`](../src/lib/payment-request-notification.ts#L41) | KT → TK | `chung.tai_khoan` | 41 |
| [`src/lib/rbac-server.ts:10`](../src/lib/rbac-server.ts#L10) | Core → TK | `chung.tai_khoan` | 10, 79 |
| [`src/lib/rbac-server.ts:105`](../src/lib/rbac-server.ts#L105) | Core → PQ | `phan_quyen.vai_tro` | 105 |
| [`src/lib/support-task-access.ts:180`](../src/lib/support-task-access.ts#L180) | CV → NS | `chung.nhan_su` | 180 |
| [`src/lib/support-task-access.ts:35`](../src/lib/support-task-access.ts#L35) | CV → NS | `chung.phong_ban` | 35, 224 |
| [`src/lib/support-task-access.ts:27`](../src/lib/support-task-access.ts#L27) | CV → TK | `chung.tai_khoan` | 27, 235 |
| [`src/lib/workflow-access.ts:109`](../src/lib/workflow-access.ts#L109) | QT → NS | `chung.nhan_su` | 109 |
| [`src/lib/workflow-access.ts:23`](../src/lib/workflow-access.ts#L23) | QT → TK | `chung.tai_khoan` | 23 |

<a id="sql"></a>

## SQL trực tiếp

109 vị trí gọi Prisma Raw trong ứng dụng, gồm cả khóa bản ghi. Đây là chỉ mục để rà thủ công, chưa gán chủ bảng cho câu lệnh ghép động.

| Tệp và dòng đầu | Các dòng |
| --- | --- |
| [`src/actions/account.ts:73`](../src/actions/account.ts#L73) | 73, 74 |
| [`src/actions/accounting-sop.ts:109`](../src/actions/accounting-sop.ts#L109) | 109 |
| [`src/actions/ai-assets-confirm.ts:48`](../src/actions/ai-assets-confirm.ts#L48) | 48, 49 |
| [`src/actions/ai-attachments.ts:24`](../src/actions/ai-attachments.ts#L24) | 24, 25, 53, 54 |
| [`src/actions/ai-chat.ts:51`](../src/actions/ai-chat.ts#L51) | 51, 52, 88, 89, 113, 114, 137, 138, 141, 181, 182 |
| [`src/actions/ai-desk.ts:37`](../src/actions/ai-desk.ts#L37) | 37 |
| [`src/actions/ai-governance.ts:20`](../src/actions/ai-governance.ts#L20) | 20, 21 |
| [`src/actions/ai-hr-write.ts:475`](../src/actions/ai-hr-write.ts#L475) | 475 |
| [`src/actions/ai-inventory-receipt.ts:30`](../src/actions/ai-inventory-receipt.ts#L30) | 30, 31, 76 |
| [`src/actions/ai-library-extension.ts:209`](../src/actions/ai-library-extension.ts#L209) | 209, 210, 217 |
| [`src/actions/ai-library.ts:51`](../src/actions/ai-library.ts#L51) | 51, 111, 231, 232, 236 |
| [`src/actions/ai-settings.ts:22`](../src/actions/ai-settings.ts#L22) | 22, 23 |
| [`src/actions/ai-work.ts:26`](../src/actions/ai-work.ts#L26) | 26, 27 |
| [`src/actions/ai.ts:82`](../src/actions/ai.ts#L82) | 82, 83, 157, 158, 192, 193, 364, 365 |
| [`src/actions/annual-plan.ts:239`](../src/actions/annual-plan.ts#L239) | 239 |
| [`src/actions/asset-overview-search.ts:34`](../src/actions/asset-overview-search.ts#L34) | 34 |
| [`src/actions/contract-ai.ts:76`](../src/actions/contract-ai.ts#L76) | 76 |
| [`src/actions/contract-review.ts:77`](../src/actions/contract-review.ts#L77) | 77, 78 |
| [`src/actions/contract.ts:33`](../src/actions/contract.ts#L33) | 33, 41 |
| [`src/actions/inventory.ts:38`](../src/actions/inventory.ts#L38) | 38, 39, 68, 70, 170 |
| [`src/actions/location.ts:151`](../src/actions/location.ts#L151) | 151, 152 |
| [`src/actions/payment-request.ts:138`](../src/actions/payment-request.ts#L138) | 138, 204, 380 |
| [`src/actions/profile.ts:26`](../src/actions/profile.ts#L26) | 26, 27 |
| [`src/actions/role.ts:96`](../src/actions/role.ts#L96) | 96, 97 |
| [`src/actions/support-task.ts:855`](../src/actions/support-task.ts#L855) | 855, 1476 |
| [`src/actions/workflow-attachments.ts:47`](../src/actions/workflow-attachments.ts#L47) | 47 |
| [`src/actions/workflow.ts:860`](../src/actions/workflow.ts#L860) | 860 |
| [`src/app/api/office/callback/route.ts:31`](../src/app/api/office/callback/route.ts#L31) | 31, 32 |
| [`src/app/api/office/library/callback/route.ts:29`](../src/app/api/office/library/callback/route.ts#L29) | 29 |
| [`src/lib/account-defaults.ts:35`](../src/lib/account-defaults.ts#L35) | 35 |
| [`src/lib/ai-admin-extension-confirmation.ts:58`](../src/lib/ai-admin-extension-confirmation.ts#L58) | 58 |
| [`src/lib/ai-model-call.ts:56`](../src/lib/ai-model-call.ts#L56) | 56, 57, 82 |
| [`src/lib/ai-payment-confirmation.ts:32`](../src/lib/ai-payment-confirmation.ts#L32) | 32 |
| [`src/lib/annual-plan-access.ts:22`](../src/lib/annual-plan-access.ts#L22) | 22, 23 |
| [`src/lib/annual-plan-mutations.ts:857`](../src/lib/annual-plan-mutations.ts#L857) | 857 |
| [`src/lib/asset-mutations.ts:47`](../src/lib/asset-mutations.ts#L47) | 47, 48 |
| [`src/lib/contract-files.ts:83`](../src/lib/contract-files.ts#L83) | 83, 84, 105 |
| [`src/lib/document-library-mutations.ts:99`](../src/lib/document-library-mutations.ts#L99) | 99, 233 |
| [`src/lib/hr-mutations.ts:21`](../src/lib/hr-mutations.ts#L21) | 21, 22, 363 |
| [`src/lib/inventory-category-mutations.ts:20`](../src/lib/inventory-category-mutations.ts#L20) | 20, 21, 24 |
| [`src/lib/location-delete.ts:35`](../src/lib/location-delete.ts#L35) | 35, 36, 38 |
| [`src/lib/office-placement-mutation.ts:17`](../src/lib/office-placement-mutation.ts#L17) | 17, 18 |
| [`src/lib/office-room-link-mutation.ts:23`](../src/lib/office-room-link-mutation.ts#L23) | 23, 24 |
| [`src/lib/payment-invoice-extraction.ts:64`](../src/lib/payment-invoice-extraction.ts#L64) | 64 |
| [`src/lib/support-task-access.ts:19`](../src/lib/support-task-access.ts#L19) | 19, 20 |
| [`src/lib/workflow-access.ts:11`](../src/lib/workflow-access.ts#L11) | 11, 12 |

<a id="khac"></a>

## Ngoài danh sách import của ứng dụng

- [Hợp đồng](../src/components/contracts/ContractPdf.tsx#L63) và [Kế toán](../src/components/accounting/PaymentPreview.tsx#L115) cùng nạp tài nguyên PDF.js từ `/api/accounting/pdf-viewer/`. Tách phần nạp trình xem, giữ kiểm tra quyền lấy từng tài liệu theo nguồn. Đường dẫn này là chuỗi, không xuất hiện trong bảng import.
- [Kiểu nút trong nhãn Quy trình](../src/lib/workflow-labels.ts#L1) phụ thuộc kiểu của UI chung. Chỉ cần xem lại nếu dùng chung dữ liệu này cho xử lý máy chủ. Đích Core được loại khỏi bảng import chéo.
- [Cài mẫu Quy trình](../scripts/install-workflow-output-template.ts#L4) dùng `validateOfficeZip` từ AI. Đổi cùng nhóm 03 khi tách tiện ích. Dưới đây là toàn bộ 13 tham chiếu từ script và Prisma đến ứng dụng.

| Nơi gọi | Đích | Tên |
| --- | --- | --- |
| [`prisma/bootstrap-hcns-layout.ts:8`](../prisma/bootstrap-hcns-layout.ts#L8) | `src/lib/office-3d/room-mapping.ts` | `RoomMappingSchema` |
| [`prisma/bootstrap-hcns-layout.ts:9`](../prisma/bootstrap-hcns-layout.ts#L9) | `src/lib/office-3d/building-mapping.ts` | `BuildingMappingSchema, resolveBuilding` |
| [`prisma/bootstrap-hcns-layout.ts:10`](../prisma/bootstrap-hcns-layout.ts#L10) | `src/lib/office-3d/building-layout.ts` | `HCNS_BUILDING_KEY` |
| [`prisma/bootstrap-khdt-layout.ts:8`](../prisma/bootstrap-khdt-layout.ts#L8) | `src/lib/office-3d/building-mapping.ts` | `BuildingMappingSchema, resolveBuilding` |
| [`prisma/bootstrap-khdt-layout.ts:9`](../prisma/bootstrap-khdt-layout.ts#L9) | `src/lib/office-3d/khdt-layout.ts` | `KHDT_DESKS, KHDT_ROOM_KEY` |
| [`prisma/bootstrap-khdt-layout.ts:10`](../prisma/bootstrap-khdt-layout.ts#L10) | `src/lib/office-3d/placement.ts` | `placementError` |
| [`prisma/seed.ts:5`](../prisma/seed.ts#L5) | `src/lib/role-catalog.ts` | `CONTRACT_ACTIONS, CONTRACT_LABELS` |
| [`scripts/install-accounting-omega-templates.ts:6`](../scripts/install-accounting-omega-templates.ts#L6) | `src/lib/accounting-omega-templates.ts` | `OMEGA_TEMPLATES` |
| [`scripts/install-accounting-omega-templates.ts:7`](../scripts/install-accounting-omega-templates.ts#L7) | `src/lib/accounting-omega-storage.ts` | `omegaTemplateDirectory` |
| [`scripts/install-workflow-output-template.ts:4`](../scripts/install-workflow-output-template.ts#L4) | `src/lib/ai-attachment-parser.ts` | `validateOfficeZip` |
| [`scripts/install-workflow-output-template.ts:5`](../scripts/install-workflow-output-template.ts#L5) | `src/lib/document-storage.ts` | `readDocument` |
| [`scripts/install-workflow-output-template.ts:6`](../scripts/install-workflow-output-template.ts#L6) | `src/lib/workflow-document-storage.ts` | `installWorkflowOutputTemplate` |
| [`scripts/install-workflow-output-template.ts:7`](../scripts/install-workflow-output-template.ts#L7) | `src/lib/workflow-output-word.ts` | `renderWorkflowOutputWord` |

<a id="import"></a>

## Chi tiết từng tham chiếu

Tên sau cùng là ký hiệu nhập ở nơi khai báo, dấu `*` chỉ tham chiếu cả mô-đun hoặc không ghi rõ tên. Dòng là đầu câu lệnh. Phần [phạm vi](#pham-vi) giải thích các mã viết tắt.

<a id="nhom-01"></a>

### 01 · Ngày giờ và hiển thị hạn (8)

Tách ngày Việt Nam và định dạng ngày. Giữ cách tính khấu hao ở Tài sản. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/annual-plan.ts:9`](../src/actions/annual-plan.ts#L9) | KH → TS | V | `src/lib/asset-depreciation.ts` | `todayVietnam` |
| [`src/app/(dashboard)/plans/[id]/page.tsx:4`](../src/app/%28dashboard%29/plans/%5Bid%5D/page.tsx#L4) | KH → TS | V | `src/lib/asset-depreciation.ts` | `todayVietnam` |
| [`src/components/ai/AiDeskExtension.tsx:10`](../src/components/ai/AiDeskExtension.tsx#L10) | AI → TS | V | `src/lib/asset-depreciation.ts` | `displayAssetDate` |
| [`src/components/annual-plans/AnnualPlanWorkspace.tsx:9`](../src/components/annual-plans/AnnualPlanWorkspace.tsx#L9) | KH → TS | V | `src/lib/asset-depreciation.ts` | `todayVietnam` |
| [`src/components/tasks/DashboardTaskSummary.tsx:9`](../src/components/tasks/DashboardTaskSummary.tsx#L9) | CV → KH | V | `src/components/annual-plans/AnnualPlanDisplay.tsx` | `dueLabel` |
| [`src/lib/ai-desk-inbox.ts:3`](../src/lib/ai-desk-inbox.ts#L3) | AI → TS | V | `src/lib/asset-depreciation.ts` | `todayVietnam` |
| [`src/lib/ai-desk-server.ts:20`](../src/lib/ai-desk-server.ts#L20) | AI → TS | V | `src/lib/asset-depreciation.ts` | `todayVietnam` |
| [`src/lib/annual-plan-actual.ts:2`](../src/lib/annual-plan-actual.ts#L2) | KH → TS | V | `src/lib/asset-depreciation.ts` | `todayVietnam` |

<a id="nhom-02"></a>

### 02 · Kiểm tra tệp, giới hạn, lỗi Công việc (9)

Tách kiểm tra tệp và lỗi kỹ thuật. Nơi nhận quyết định hạn mức và định dạng được phép. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-library.ts:22`](../src/actions/ai-library.ts#L22) | AI → CV | V | `src/lib/support-task.ts` | `TASK_FILE_LIMIT` |
| [`src/actions/payment-request.ts:13`](../src/actions/payment-request.ts#L13) | KT → CV | V | `src/lib/support-task-storage.ts` | `validateTaskFile` |
| [`src/actions/payment-request.ts:16`](../src/actions/payment-request.ts#L16) | KT → CV | V | `src/lib/support-task-access.ts` | `TaskError` |
| [`src/actions/workflow-attachments.ts:9`](../src/actions/workflow-attachments.ts#L9) | QT → CV | V | `src/lib/support-task-storage.ts` | `validateTaskFile` |
| [`src/app/api/office/library/callback/route.ts:6`](../src/app/api/office/library/callback/route.ts#L6) | TL → CV | V | `src/lib/support-task-storage.ts` | `validateTaskFile` |
| [`src/lib/ai-payment-confirmation.ts:8`](../src/lib/ai-payment-confirmation.ts#L8) | AI → CV | V | `src/lib/support-task-storage.ts` | `validateTaskFile` |
| [`src/lib/document-library-mutations.ts:10`](../src/lib/document-library-mutations.ts#L10) | TL → CV | V | `src/lib/support-task-storage.ts` | `validateTaskFile` |
| [`src/lib/payment-invoice-extraction.ts:21`](../src/lib/payment-invoice-extraction.ts#L21) | KT → CV | V | `src/lib/support-task-storage.ts` | `validateTaskFile` |
| [`src/lib/payment-invoice-extraction.ts:22`](../src/lib/payment-invoice-extraction.ts#L22) | KT → CV | V | `src/lib/support-task-access.ts` | `TaskError` |

<a id="nhom-04"></a>

### 04 · Kế toán dùng xuất file, QR và URL Quy trình (5)

Tách tiện ích Word, ảnh QR, PDF và dựng URL. Giữ địa chỉ hồ sơ và quy tắc ký của từng bên. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/app/api/accounting/requests/[id]/document/route.ts:5`](../src/app/api/accounting/requests/%5Bid%5D/document/route.ts#L5) | KT → QT | V | `src/lib/workflow-output-pdf.ts` | `renderWorkflowOutputPdf` |
| [`src/app/api/accounting/requests/[id]/document/route.ts:6`](../src/app/api/accounting/requests/%5Bid%5D/document/route.ts#L6) | KT → QT | V | `src/lib/workflow-output.ts` | `workflowRecordUrl` |
| [`src/components/accounting/PaymentPreview.tsx:8`](../src/components/accounting/PaymentPreview.tsx#L8) | KT → QT | V | `src/lib/workflow-signatures.ts` | `workflowSignerPath` |
| [`src/lib/payment-request-word.ts:5`](../src/lib/payment-request-word.ts#L5) | KT → QT | V | `src/lib/workflow-output-footer.ts` | `readWordPart, templateQrDrawing` |
| [`src/lib/payment-request-word.ts:6`](../src/lib/payment-request-word.ts#L6) | KT → QT | V | `src/lib/workflow-signatures.ts` | `workflowSignerPath` |

<a id="nhom-06"></a>

### 06 · Hiệu lực cây vị trí dùng hàm Tài sản (2)

Đưa kiểm tra cây còn hiệu lực về Vị trí. Giữ điều kiện gán người và gán tài sản riêng. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-inventory-receipt.ts:11`](../src/actions/ai-inventory-receipt.ts#L11) | AI → TS | V | `src/lib/asset-location.ts` | `isAvailableAssetLocation` |
| [`src/actions/inventory.ts:10`](../src/actions/inventory.ts#L10) | VT → TS | V | `src/lib/asset-location.ts` | `isAvailableAssetLocation` |

<a id="nhom-09"></a>

### 09 · Dữ liệu biểu mẫu và kiểu nằm dưới giao diện (7)

Đặt bộ chuyển đổi thuần và kiểu dữ liệu ở thư viện của chủ sở hữu. Tách phần chỉ phục vụ biểu mẫu. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-assets-confirm.ts:20`](../src/actions/ai-assets-confirm.ts#L20) | AI → TS | V | `src/components/assets/asset-form-values.ts` | `assetFormValues` |
| [`src/actions/ai.ts:27`](../src/actions/ai.ts#L27) | AI → TS | V | `src/components/assets/asset-form-values.ts` | `assetFormValues` |
| [`src/components/ai/AiInventoryReceiptCard.tsx:15`](../src/components/ai/AiInventoryReceiptCard.tsx#L15) | AI → VT | T | `src/components/inventory/types.ts` | `InventoryOptions` |
| [`src/components/office-3d/building/ObjectEditDialog.tsx:9`](../src/components/office-3d/building/ObjectEditDialog.tsx#L9) | 3D → TS | T | `src/components/assets/types.ts` | `AssetRow, AssetCategory` |
| [`src/lib/ai-asset-extension-server.ts:9`](../src/lib/ai-asset-extension-server.ts#L9) | AI → TS | V | `src/components/assets/asset-form-values.ts` | `assetFormValues` |
| [`src/lib/ai-inventory-tools.ts:3`](../src/lib/ai-inventory-tools.ts#L3) | AI → VT | T | `src/components/inventory/types.ts` | `InventoryDetail, InventoryItem, InventoryOptions` |
| [`src/lib/ai-pilot-tools.ts:5`](../src/lib/ai-pilot-tools.ts#L5) | AI → TS | T | `src/components/assets/types.ts` | `AssetRow, AssetCategory` |

<a id="nhom-03"></a>

### 03 · Đọc tệp, ZIP, chuyển PDF và giới hạn AI (10)

Tách kiểm tra ZIP, đọc tệp và chuyển đổi. Phá vòng parser ↔ runtime trước. Giữ hạn mức AI riêng. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/lib/contract-files.ts:6`](../src/lib/contract-files.ts#L6) | HD → AI | V | `src/lib/ai-config.ts` | `AI_LIMITS` |
| [`src/lib/contract-files.ts:7`](../src/lib/contract-files.ts#L7) | HD → AI | V | `src/lib/ai-attachment-parser.ts` | `AttachmentError, safeAttachmentName` |
| [`src/lib/contract-files.ts:8`](../src/lib/contract-files.ts#L8) | HD → AI | V | `src/lib/ai-document-runtime.ts` | `convertOfficeToPdf, runDocumentWorker` |
| [`src/lib/payment-request-pdf.ts:3`](../src/lib/payment-request-pdf.ts#L3) | KT → AI | V | `src/lib/ai-document-runtime.ts` | `convertOfficeToPdf` |
| [`src/lib/support-task-storage.ts:7`](../src/lib/support-task-storage.ts#L7) | CV → AI | V | `src/lib/ai-attachment-parser.ts` | `validateOfficeZip` |
| [`src/lib/weekly-workbook.ts:5`](../src/lib/weekly-workbook.ts#L5) | TL → AI | V | `src/lib/ai-config.ts` | `AI_LIMITS` |
| [`src/lib/weekly-workbook.ts:6`](../src/lib/weekly-workbook.ts#L6) | TL → AI | V | `src/lib/ai-attachment-parser.ts` | `validateOfficeZip` |
| [`src/lib/workflow-attachment-print.ts:8`](../src/lib/workflow-attachment-print.ts#L8) | QT → AI | V | `src/lib/ai-attachment-parser.ts` | `AttachmentError` |
| [`src/lib/workflow-attachment-print.ts:9`](../src/lib/workflow-attachment-print.ts#L9) | QT → AI | V | `src/lib/ai-document-runtime.ts` | `convertOfficeToPdf` |
| [`src/lib/workflow-output-pdf.ts:1`](../src/lib/workflow-output-pdf.ts#L1) | QT → AI | V | `src/lib/ai-document-runtime.ts` | `convertOfficeToPdf` |

<a id="nhom-05"></a>

### 05 · Tiện ích ONLYOFFICE nằm chung với phiên chat (7)

Tách ký, kiểm tra callback và giới hạn tải khỏi logic phiên chỉnh sửa tệp chat. Xác minh quyền riêng từng nguồn. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/contract-files.ts:8`](../src/actions/contract-files.ts#L8) | HD → AI | V | `src/lib/office-editor.ts` | `OfficeError, officeEnvironment, signOfficePayload` |
| [`src/actions/document-office.ts:6`](../src/actions/document-office.ts#L6) | TL → AI | V | `src/lib/office-editor.ts` | `OfficeError, officeEnvironment, signOfficePayload` |
| [`src/app/api/office/contracts/callback/route.ts:5`](../src/app/api/office/contracts/callback/route.ts#L5) | HD → AI | V | `src/lib/office-editor.ts` | `boundedOfficeBytes, officeResultUrl, verifyOfficeCallback` |
| [`src/app/api/office/library/callback/route.ts:4`](../src/app/api/office/library/callback/route.ts#L4) | TL → AI | V | `src/lib/office-editor.ts` | `boundedOfficeBytes, officeResultUrl, verifyOfficeCallback` |
| [`src/lib/contract-files.ts:14`](../src/lib/contract-files.ts#L14) | HD → AI | V | `src/lib/office-editor.ts` | `officeUploadId` |
| [`src/lib/contract-office.ts:7`](../src/lib/contract-office.ts#L7) | HD → AI | V | `src/lib/office-editor.ts` | `officeCapabilityKey, OfficeError` |
| [`src/lib/document-office.ts:8`](../src/lib/document-office.ts#L8) | TL → AI | V | `src/lib/office-editor.ts` | `officeCapabilityKey, OfficeError` |

<a id="nhom-07"></a>

### 07 · Tìm người và phòng dùng quy ước phiếu việc (2)

Kiểm tra bí danh hỗ trợ IT trước khi dùng cho tìm người duyệt. Chỉ chia sẻ phần chuẩn hóa từ khóa. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-hr-read.ts:15`](../src/actions/ai-hr-read.ts#L15) | AI → CV | V | `src/lib/support-target-search.ts` | `matchesSupportTarget` |
| [`src/actions/ai-workflow.ts:22`](../src/actions/ai-workflow.ts#L22) | AI → CV | V | `src/lib/support-target-search.ts` | `matchesSupportTarget` |

<a id="nhom-08"></a>

### 08 · Danh mục quyền Công việc và phiên đăng nhập (16)

Công bố mã và hàm kiểm tra quyền qua tệp nhỏ. Phiên và danh mục quyền tránh kéo theo toàn bộ nghiệp vụ phiếu việc. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/role.ts:4`](../src/actions/role.ts#L4) | PQ → CV | V | `src/lib/support-task.ts` | `taskActions` |
| [`src/components/layout/Sidebar.tsx:11`](../src/components/layout/Sidebar.tsx#L11) | TH → CV | V | `src/lib/support-task.ts` | `canTask` |
| [`src/components/roles/RoleManager.tsx:2`](../src/components/roles/RoleManager.tsx#L2) | PQ → CV | V | `src/lib/support-task.ts` | `TASK_LABELS, TaskAction` |
| [`src/components/roles/permission-groups.ts:14`](../src/components/roles/permission-groups.ts#L14) | PQ → CV | V | `src/lib/support-task.ts` | `TASK_ACTIONS, TASK_LABELS` |
| [`src/components/roles/permission-help.ts:2`](../src/components/roles/permission-help.ts#L2) | PQ → CV | T | `src/lib/support-task.ts` | `TaskAction` |
| [`src/lib/account-session.ts:1`](../src/lib/account-session.ts#L1) | Core → CV | V | `src/lib/support-task.ts` | `taskActions` |
| [`src/lib/ai-admin-extension-server.ts:15`](../src/lib/ai-admin-extension-server.ts#L15) | AI → CV | V | `src/lib/support-task.ts` | `taskActions` |
| [`src/lib/ai-admin-extension.ts:11`](../src/lib/ai-admin-extension.ts#L11) | AI → CV | V | `src/lib/support-task.ts` | `TASK_LABELS` |
| [`src/lib/ai-chat-server.ts:12`](../src/lib/ai-chat-server.ts#L12) | AI → CV | V | `src/lib/support-task.ts` | `taskActions` |
| [`src/lib/ai-desk-inbox.ts:6`](../src/lib/ai-desk-inbox.ts#L6) | AI → CV | V | `src/lib/support-task.ts` | `canTask` |
| [`src/lib/ai-desk-server.ts:23`](../src/lib/ai-desk-server.ts#L23) | AI → CV | V | `src/lib/support-task.ts` | `canTask` |
| [`src/lib/ai-tool-access.ts:2`](../src/lib/ai-tool-access.ts#L2) | AI → CV | V | `src/lib/support-task.ts` | `canTask` |
| [`src/lib/auth.ts:11`](../src/lib/auth.ts#L11) | Core → CV | T | `src/lib/support-task.ts` | `TaskAction` |
| [`src/lib/notification-access.ts:8`](../src/lib/notification-access.ts#L8) | TB → CV | V | `src/lib/support-task.ts` | `canTask` |
| [`src/lib/role-catalog.ts:1`](../src/lib/role-catalog.ts#L1) | PQ → CV | V | `src/lib/support-task.ts` | `TASK_ACTIONS, TaskAction` |
| [`src/lib/validations/role.ts:1`](../src/lib/validations/role.ts#L1) | PQ → CV | V | `src/lib/support-task.ts` | `TASK_ACTIONS` |

<a id="nhom-10"></a>

### 10 · Điều hướng Kế hoạch và Quy trình đặt tại Công việc (13)

Đặt bộ dựng URL dưới phân hệ đích, dùng chung kiểm tra địa chỉ quay lại. Giữ bộ lọc, liên kết cũ và giới hạn chuyển hướng. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/app/(dashboard)/accounting/requests/[id]/page.tsx:6`](../src/app/%28dashboard%29/accounting/requests/%5Bid%5D/page.tsx#L6) | KT → CV | V | `src/lib/task-navigation.ts` | `taskReturnHref` |
| [`src/app/(dashboard)/workflows/[id]/page.tsx:6`](../src/app/%28dashboard%29/workflows/%5Bid%5D/page.tsx#L6) | QT → CV | V | `src/lib/task-navigation.ts` | `taskReturnHref, taskReturnLabel` |
| [`src/components/ai/AiWorkflowProposal.tsx:10`](../src/components/ai/AiWorkflowProposal.tsx#L10) | AI → CV | V | `src/lib/task-navigation.ts` | `workflowDetailHref` |
| [`src/components/annual-plans/AnnualLinkedWorkflows.tsx:8`](../src/components/annual-plans/AnnualLinkedWorkflows.tsx#L8) | KH → CV | V | `src/lib/task-navigation.ts` | `workflowDetailHref` |
| [`src/components/annual-plans/AnnualPlanTaskList.tsx:2`](../src/components/annual-plans/AnnualPlanTaskList.tsx#L2) | KH → CV | V | `src/lib/task-navigation.ts` | `annualListHref, readAnnualFilters, TaskSearchParams` |
| [`src/components/annual-plans/AnnualPlanWorkspace.tsx:23`](../src/components/annual-plans/AnnualPlanWorkspace.tsx#L23) | KH → CV | V | `src/lib/task-navigation.ts` | `annualReturnHref, taskReturnLabel` |
| [`src/components/annual-plans/AnnualWorkListView.tsx:7`](../src/components/annual-plans/AnnualWorkListView.tsx#L7) | KH → CV | V | `src/lib/task-navigation.ts` | `annualListHref` |
| [`src/components/annual-plans/work-list-navigation.ts:1`](../src/components/annual-plans/work-list-navigation.ts#L1) | KH → CV | V | `src/lib/task-navigation.ts` | `annualOverviewFilter, annualOverviewHref, annualReturnHref, AnnualOverviewFilter` |
| [`src/components/workflows/WorkflowDetail.tsx:9`](../src/components/workflows/WorkflowDetail.tsx#L9) | QT → CV | V | `src/lib/task-navigation.ts` | `taskReturnLabel, workflowDetailHref` |
| [`src/components/workflows/WorkflowTemplateCatalog.tsx:12`](../src/components/workflows/WorkflowTemplateCatalog.tsx#L12) | QT → CV | T | `src/lib/task-navigation.ts` | `WorkflowCatalogFilter` |
| [`src/components/workflows/WorkflowWorkspace.tsx:13`](../src/components/workflows/WorkflowWorkspace.tsx#L13) | QT → CV | V | `src/lib/task-navigation.ts` | `workflowDetailHref, workflowWorkspaceHref, workflowWorkspaceState` |
| [`src/lib/ai-admin-extension-server.ts:21`](../src/lib/ai-admin-extension-server.ts#L21) | AI → CV | V | `src/lib/task-navigation.ts` | `annualNotificationHref, taskNotificationHref, workflowDetailHref` |
| [`src/lib/task-navigation.ts:2`](../src/lib/task-navigation.ts#L2) | CV → KH | V | `src/lib/annual-plan.ts` | `annualWorkFilters, AnnualWorkFilters` |

<a id="nhom-11"></a>

### 11 · Điều hướng, lỗi và breadcrumb ở giao diện riêng (4)

Dùng thành phần điều hướng hoặc thông báo lỗi chung khi thực sự giống nhau. Giữ nội dung nghiệp vụ ở nơi gọi. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/app/(dashboard)/asset-management/[preview]/page.tsx:2`](../src/app/%28dashboard%29/asset-management/%5Bpreview%5D/page.tsx#L2) | TS → VT | V | `src/components/inventory/ManagementBreadcrumb.tsx` | `ManagementBreadcrumb` |
| [`src/app/(dashboard)/assets/page.tsx:5`](../src/app/%28dashboard%29/assets/page.tsx#L5) | TS → VT | V | `src/components/inventory/ManagementBreadcrumb.tsx` | `ManagementBreadcrumb` |
| [`src/app/(dashboard)/tasks/overview/page.tsx:6`](../src/app/%28dashboard%29/tasks/overview/page.tsx#L6) | CV → KH | V | `src/components/annual-plans/AnnualPlanDisplay.tsx` | `AnnualReadError` |
| [`src/components/tasks/DashboardTaskSummary.tsx:6`](../src/components/tasks/DashboardTaskSummary.tsx#L6) | CV → AI | V | `src/components/ai/DashboardWorkspace.tsx` | `DashboardWorkflowLink` |

<a id="nhom-12"></a>

### 12 · Thông báo liên phân hệ đặt tại Công việc (6)

Tách luồng đọc chuông theo tài khoản khỏi action Công việc. Từng bên giữ kiểm tra quyền và đường dẫn hồ sơ. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/support-task.ts:11`](../src/actions/support-task.ts#L11) | CV → HD | V | `src/lib/contract.ts` | `CONTRACT_STATUS, ContractStatus` |
| [`src/actions/support-task.ts:12`](../src/actions/support-task.ts#L12) | CV → TB | V | `src/lib/notification-access.ts` | `notificationAccess` |
| [`src/actions/support-task.ts:14`](../src/actions/support-task.ts#L14) | CV → KT | V | `src/lib/payment-request.ts` | `paymentStatusLabels, PaymentRequestStatus` |
| [`src/actions/support-task.ts:16`](../src/actions/support-task.ts#L16) | CV → QT | V | `src/lib/workflow-labels.ts` | `WORKFLOW_EVENTS` |
| [`src/components/layout/Header.tsx:12`](../src/components/layout/Header.tsx#L12) | TH → CV | V | `src/components/tasks/TaskNotifications.tsx` | `AccountNotifications` |
| [`src/lib/ai-admin-extension-server.ts:17`](../src/lib/ai-admin-extension-server.ts#L17) | AI → CV | V | `src/actions/support-task.ts` | `getTaskNotifications` |

<a id="nhom-13"></a>

### 13 · Schema tài khoản ghép với hồ sơ nhân sự (2)

Kiểm tra ranh giới schema tài khoản và hồ sơ. Cho phép ghép khi tạo tài khoản kèm nhân sự. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/account.ts:10`](../src/actions/account.ts#L10) | TK → NS | V | `src/lib/validations/user.ts` | `AccountSchema, AccountInput` |
| [`src/components/accounts/AccountManager.tsx:14`](../src/components/accounts/AccountManager.tsx#L14) | TK → NS | V | `src/lib/validations/user.ts` | `AccountSchema, AccountInput` |

<a id="nhom-14"></a>

### 14 · Đường dẫn chuyên biệt tại đăng nhập, hồ sơ, vị trí (4)

Giữ liên kết sâu hợp lệ qua đăng nhập. Xác minh liên kết HCNS cố định có cần thay bằng liên kết theo phòng. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/app/(auth)/login/page.tsx:3`](../src/app/%28auth%29/login/page.tsx#L3) | Core → TS | V | `src/lib/asset-link.ts` | `assetReturnPath` |
| [`src/app/(dashboard)/profile/page.tsx:4`](../src/app/%28dashboard%29/profile/page.tsx#L4) | CN → TS | V | `src/lib/asset-link.ts` | `assetReturnPath` |
| [`src/components/locations/LocationManager.tsx:4`](../src/components/locations/LocationManager.tsx#L4) | VTri → 3D | V | `src/lib/office-3d/building-navigation.ts` | `HCNS_URL` |
| [`src/middleware.ts:4`](../src/middleware.ts#L4) | Core → TS | V | `src/lib/asset-link.ts` | `assetPath, assetReturnPath, parseAssetId` |

<a id="nhom-15"></a>

### 15 · Vị trí hiểu thông báo lỗi Vật tư (1)

Kiểm tra mã lỗi ràng buộc, để Vật tư công bố cách nhận diện lỗi thay vì để Vị trí hiểu chuỗi lỗi nội bộ. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/location.ts:3`](../src/actions/location.ts#L3) | VTri → VT | V | `src/lib/inventory.ts` | `inventoryDbMessage` |

<a id="nhom-16"></a>

### 16 · Thư viện máy chủ gọi ngược Server Action (4)

Kiểm tra chiều gọi và xác thực khi AI gọi action. Giữ action nếu đã là đầu vào phù hợp, tránh vòng ngược về AI. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/lib/ai-asset-extension-server.ts:12`](../src/lib/ai-asset-extension-server.ts#L12) | AI → VTri | V | `src/actions/location.ts` | `getLocationDeletionPreview, getLocationHistory` |
| [`src/lib/ai-asset-extension-server.ts:13`](../src/lib/ai-asset-extension-server.ts#L13) | AI → TS | V | `src/actions/asset.ts` | `getAssetHistory` |
| [`src/lib/ai-desk-server.ts:3`](../src/lib/ai-desk-server.ts#L3) | AI → KH | V | `src/actions/annual-plan.ts` | `getAnnualPlan` |
| [`src/lib/ai-desk-server.ts:4`](../src/lib/ai-desk-server.ts#L4) | AI → KH | V | `src/actions/annual-plan-ai.ts` | `suggestAnnualPlanItems` |

<a id="nhom-17"></a>

### 17 · Nghiệp vụ phụ thuộc cấu trúc hoặc xác nhận của chat (15)

Giữ xác nhận của người dùng. Tách kiểu dữ liệu và kiểm tra phiên chat khỏi xử lý nghiệp vụ nếu đang trộn lẫn. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/account.ts:2`](../src/actions/account.ts#L2) | TK → AI | V | `src/lib/ai-admin-extension-confirmation.ts` | `confirmAdminCard, AdminConfirmation` |
| [`src/actions/accounting-sop.ts:9`](../src/actions/accounting-sop.ts#L9) | KT → AI | V | `src/lib/ai-payment-confirmation.ts` | `loadPaymentCard, PaymentCardError` |
| [`src/actions/accounting-sop.ts:10`](../src/actions/accounting-sop.ts#L10) | KT → AI | T | `src/lib/ai-payment.ts` | `PaymentChatSource` |
| [`src/actions/payment-request.ts:14`](../src/actions/payment-request.ts#L14) | KT → AI | T | `src/lib/ai-payment.ts` | `PaymentChatSource` |
| [`src/actions/payment-request.ts:15`](../src/actions/payment-request.ts#L15) | KT → AI | V | `src/lib/ai-payment-confirmation.ts` | `loadPaymentCard, copyPaymentEvidence, cleanupPaymentEvidence, PaymentCardError` |
| [`src/actions/profile.ts:18`](../src/actions/profile.ts#L18) | CN → AI | V | `src/lib/ai-chat.ts` | `AiPreferencesSchema` |
| [`src/actions/role.ts:2`](../src/actions/role.ts#L2) | PQ → AI | V | `src/lib/ai-admin-extension-confirmation.ts` | `confirmAdminCard, AdminConfirmation` |
| [`src/actions/role.ts:3`](../src/actions/role.ts#L3) | PQ → AI | V | `src/lib/ai-admin-extension.ts` | `actionModules` |
| [`src/actions/workflow.ts:15`](../src/actions/workflow.ts#L15) | QT → AI | V | `src/lib/ai-chat.ts` | `ChatMetadataSchema` |
| [`src/actions/workflow.ts:16`](../src/actions/workflow.ts#L16) | QT → AI | V | `src/lib/ai-chat-server.ts` | `assertChatSources` |
| [`src/components/accounting/AccountingSopEditor.tsx:8`](../src/components/accounting/AccountingSopEditor.tsx#L8) | KT → AI | T | `src/lib/ai-payment.ts` | `PaymentChatSource` |
| [`src/components/accounting/PaymentRequestEditor.tsx:11`](../src/components/accounting/PaymentRequestEditor.tsx#L11) | KT → AI | T | `src/lib/ai-payment.ts` | `PaymentCardData, PaymentChatSource` |
| [`src/components/accounting/PaymentReview.tsx:8`](../src/components/accounting/PaymentReview.tsx#L8) | KT → AI | T | `src/lib/ai-payment.ts` | `PaymentChatSource` |
| [`src/components/profile/AiPreferences.tsx:9`](../src/components/profile/AiPreferences.tsx#L9) | CN → AI | V | `src/lib/ai-chat.ts` | `AiPreferencesSchema` |
| [`src/components/tasks/TaskDetail.tsx:26`](../src/components/tasks/TaskDetail.tsx#L26) | CV → AI | T | `src/lib/ai-support-task.ts` | `AiTaskCard` |

<a id="nhom-18"></a>

### 18 · AI chạm xử lý ghi hoặc kho tệp nghiệp vụ (12)

Đối chiếu luồng AI với luồng nhập tay về quyền, kiểm tra dữ liệu, giao dịch, nhật ký và dọn tệp khi lỗi. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-assets-confirm.ts:13`](../src/actions/ai-assets-confirm.ts#L13) | AI → TS | V | `src/lib/asset-mutations.ts` | `AssetError, assetSelection, serializeAsset, saveAssetCategoryRow, saveAssetRow` |
| [`src/actions/ai-assets-confirm.ts:14`](../src/actions/ai-assets-confirm.ts#L14) | AI → VT | V | `src/lib/inventory-category-mutations.ts` | `InventoryError, saveInventoryCategoryRow` |
| [`src/actions/ai-assets-confirm.ts:15`](../src/actions/ai-assets-confirm.ts#L15) | AI → VTri | V | `src/lib/location-delete.ts` | `LocationError, deleteLocationRow` |
| [`src/actions/ai-assets-confirm.ts:16`](../src/actions/ai-assets-confirm.ts#L16) | AI → 3D | V | `src/lib/office-room-link-mutation.ts` | `linkOfficeRoomRow` |
| [`src/actions/ai-assets-confirm.ts:17`](../src/actions/ai-assets-confirm.ts#L17) | AI → 3D | V | `src/lib/office-placement-mutation.ts` | `PlacementError, saveOfficePlacementRow` |
| [`src/actions/ai-desk.ts:8`](../src/actions/ai-desk.ts#L8) | AI → KH | V | `src/lib/annual-plan-mutations.ts` | `applyAnnualChange` |
| [`src/actions/ai-hr-write.ts:18`](../src/actions/ai-hr-write.ts#L18) | AI → NS | V | `src/lib/hr-mutations.ts` | `checkHrDepartmentDeletion, deleteHrDepartment, employeeInitialSecret, lockHr, writeHrDepartment, writeHrDirectManager, writeHrEmployee, writeHrWorkLocation` |
| [`src/actions/ai-library-extension.ts:11`](../src/actions/ai-library-extension.ts#L11) | AI → TL | V | `src/lib/document-library-mutations.ts` | `library` |
| [`src/actions/ai-library.ts:12`](../src/actions/ai-library.ts#L12) | AI → TL | V | `src/lib/document-storage.ts` | `readDocument, storeDocument, discardDocument` |
| [`src/lib/ai-asset-extension-server.ts:6`](../src/lib/ai-asset-extension-server.ts#L6) | AI → TS | V | `src/lib/asset-mutations.ts` | `AssetError` |
| [`src/lib/ai-asset-extension-server.ts:8`](../src/lib/ai-asset-extension-server.ts#L8) | AI → TS | V | `src/lib/asset-mutations.ts` | `assetSelection, serializeAsset` |
| [`src/lib/ai-payment-confirmation.ts:9`](../src/lib/ai-payment-confirmation.ts#L9) | AI → KT | V | `src/lib/payment-request-storage.ts` | `storePaymentFile, unlinkPaymentFile` |

<a id="nhom-19"></a>

### 19 · AI biết cấu trúc bố trí 3D (9)

Dùng đầu vào chỉnh vị trí do 3D công bố. Tránh nhân đôi quy tắc tọa độ hoặc kiểu nội bộ. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-assets-confirm.ts:18`](../src/actions/ai-assets-confirm.ts#L18) | AI → 3D | V | `src/lib/office-3d/placement.ts` | `PlacementSchema` |
| [`src/actions/ai-assets-confirm.ts:19`](../src/actions/ai-assets-confirm.ts#L19) | AI → 3D | V | `src/lib/office-3d/room-link.ts` | `RoomLinkError, RoomLinkSchema` |
| [`src/components/ai/AiAssetExtension.tsx:8`](../src/components/ai/AiAssetExtension.tsx#L8) | AI → 3D | V | `src/lib/office-3d/building-layout.ts` | `BUILDING_ROOMS` |
| [`src/lib/ai-asset-extension-server.ts:5`](../src/lib/ai-asset-extension-server.ts#L5) | AI → 3D | V | `src/lib/office-3d/room-link.ts` | `RoomLinkError` |
| [`src/lib/ai-asset-extension-server.ts:15`](../src/lib/ai-asset-extension-server.ts#L15) | AI → 3D | V | `src/lib/office-3d/building-mapping-server.ts` | `readBuildingMapping` |
| [`src/lib/ai-asset-extension-server.ts:16`](../src/lib/ai-asset-extension-server.ts#L16) | AI → 3D | V | `src/lib/office-3d/room-link.ts` | `roomLinkOptions, RoomLinkSchema` |
| [`src/lib/ai-asset-extension-server.ts:17`](../src/lib/ai-asset-extension-server.ts#L17) | AI → 3D | V | `src/lib/office-3d/building-mapping.ts` | `resolveBuilding` |
| [`src/lib/ai-asset-extension-server.ts:18`](../src/lib/ai-asset-extension-server.ts#L18) | AI → 3D | V | `src/lib/office-3d/building-layout.ts` | `BUILDING_ROOMS, isDirectWorkPoint, isManageableSpace` |
| [`src/lib/ai-asset-extension-server.ts:19`](../src/lib/ai-asset-extension-server.ts#L19) | AI → 3D | V | `src/lib/office-3d/placement.ts` | `PlacementSchema, placementSize, placementError, PlacementShape` |

<a id="nhom-20"></a>

### 20 · AI biết cấu trúc sơ đồ Quy trình (3)

Quy trình làm chủ kiểm tra sơ đồ. AI dùng dữ liệu đã công bố để tạo đề xuất. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-workflow.ts:16`](../src/actions/ai-workflow.ts#L16) | AI → QT | V | `src/lib/workflow-diagram.ts` | `diagramChoices, diagramForLegacyTemplate, diagramPublicationIssues, diagramStepNodes, readWorkflowDiagram, WorkflowDiagram, WorkflowFormField` |
| [`src/actions/ai-workflow.ts:17`](../src/actions/ai-workflow.ts#L17) | AI → QT | V | `src/lib/workflow-diagram-layout.ts` | `placeAddedDiagramNodes, verticalDiagram` |
| [`src/lib/ai-workflow.ts:5`](../src/lib/ai-workflow.ts#L5) | AI → QT | V | `src/lib/workflow-diagram.ts` | `diagramSchema, workflowAssignmentSchema` |

<a id="nhom-A"></a>

### A · Gọi action của bên sở hữu (25)

Kiểm tra action là điểm vào được hỗ trợ và kiểm tra quyền phía máy chủ. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-admin-extension.ts:9`](../src/actions/ai-admin-extension.ts#L9) | AI → TK | V | `src/actions/account.ts` | `getAccounts, saveAccount` |
| [`src/actions/ai-admin-extension.ts:10`](../src/actions/ai-admin-extension.ts#L10) | AI → PQ | V | `src/actions/role.ts` | `getRoles, saveRole, assignAccountRoles` |
| [`src/actions/ai-hr-read.ts:19`](../src/actions/ai-hr-read.ts#L19) | AI → VTri | V | `src/actions/location.ts` | `getLocationOptions` |
| [`src/actions/ai-inventory.ts:10`](../src/actions/ai-inventory.ts#L10) | AI → VT | V | `src/actions/inventory.ts` | `getInventory, getInventoryDetail, getInventoryOptions` |
| [`src/actions/ai-payment.ts:8`](../src/actions/ai-payment.ts#L8) | AI → KT | V | `src/actions/payment-request.ts` | `getPaymentRequest, getPaymentRequestFormContext` |
| [`src/actions/ai-payment.ts:9`](../src/actions/ai-payment.ts#L9) | AI → KT | V | `src/actions/accounting-sop.ts` | `getAccountingSopCatalog` |
| [`src/actions/ai-support-task.ts:14`](../src/actions/ai-support-task.ts#L14) | AI → CV | V | `src/actions/support-task.ts` | `getCreatedTaskByRequest, getSupportTask, getSupportTasks, getTaskOptions` |
| [`src/actions/ai-workflow.ts:23`](../src/actions/ai-workflow.ts#L23) | AI → QT | V | `src/actions/workflow.ts` | `getWorkflowDetail` |
| [`src/actions/ai.ts:26`](../src/actions/ai.ts#L26) | AI → TS | V | `src/actions/asset.ts` | `getAsset, getAssetCategories, getAssetAssignmentOptions` |
| [`src/app/(dashboard)/employees/page.tsx:7`](../src/app/%28dashboard%29/employees/page.tsx#L7) | NS → VTri | V | `src/actions/location.ts` | `getLocationOptions` |
| [`src/app/(dashboard)/tasks/overview/page.tsx:4`](../src/app/%28dashboard%29/tasks/overview/page.tsx#L4) | CV → KH | V | `src/actions/annual-plan.ts` | `getAnnualWorkList` |
| [`src/components/ai/AiDeskExtension.tsx:5`](../src/components/ai/AiDeskExtension.tsx#L5) | AI → KH | V | `src/actions/annual-plan.ts` | `getAnnualPlan` |
| [`src/components/ai/AiInventoryReceiptCard.tsx:11`](../src/components/ai/AiInventoryReceiptCard.tsx#L11) | AI → VT | V | `src/actions/inventory.ts` | `getInventoryOptions` |
| [`src/components/ai/AiLibraryExtension.tsx:10`](../src/components/ai/AiLibraryExtension.tsx#L10) | AI → TL | V | `src/actions/documents.ts` | `folderDestinations` |
| [`src/components/ai/AiPaymentExtension.tsx:6`](../src/components/ai/AiPaymentExtension.tsx#L6) | AI → KT | V | `src/actions/payment-request.ts` | `decidePaymentRequest` |
| [`src/components/ai/AiSupportTicket.tsx:3`](../src/components/ai/AiSupportTicket.tsx#L3) | AI → CV | V | `src/actions/support-task.ts` | `getCreatedTaskByRequest` |
| [`src/components/ai/AiWorkflowProposal.tsx:6`](../src/components/ai/AiWorkflowProposal.tsx#L6) | AI → QT | V | `src/actions/workflow.ts` | `confirmAiWorkflowProposal` |
| [`src/components/assets/AssetDetailEditor.tsx:11`](../src/components/assets/AssetDetailEditor.tsx#L11) | TS → VTri | V | `src/actions/location.ts` | `getLocationOptions` |
| [`src/components/assets/AssetForm.tsx:10`](../src/components/assets/AssetForm.tsx#L10) | TS → VTri | V | `src/actions/location.ts` | `getLocationOptions` |
| [`src/components/assets/AssetInlineEditor.tsx:10`](../src/components/assets/AssetInlineEditor.tsx#L10) | TS → VTri | V | `src/actions/location.ts` | `getLocationOptions` |
| [`src/components/locations/LocationAssets.tsx:7`](../src/components/locations/LocationAssets.tsx#L7) | VTri → TS | V | `src/actions/asset.ts` | `assignAssetLocation, getAssetLocationCandidates` |
| [`src/components/locations/LocationPeople.tsx:7`](../src/components/locations/LocationPeople.tsx#L7) | VTri → NS | V | `src/actions/employee.ts` | `assignEmployeeLocation` |
| [`src/components/office-3d/building/ObjectEditDialog.tsx:6`](../src/components/office-3d/building/ObjectEditDialog.tsx#L6) | 3D → TS | V | `src/actions/asset.ts` | `getAsset, getAssetCategories` |
| [`src/components/office-3d/building/ObjectEditDialog.tsx:7`](../src/components/office-3d/building/ObjectEditDialog.tsx#L7) | 3D → NS | V | `src/actions/employee.ts` | `getEmployeeForEdit` |
| [`src/components/office-3d/building/RoomPointPanel.tsx:9`](../src/components/office-3d/building/RoomPointPanel.tsx#L9) | 3D → VTri | V | `src/actions/location.ts` | `getLocations` |

<a id="nhom-I"></a>

### I · Cầu nối AI với nghiệp vụ (94)

Xác nhận chức năng AI được gọi có hợp đồng rõ, dùng đúng phạm vi người dùng. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-admin-extension.ts:12`](../src/actions/ai-admin-extension.ts#L12) | AI → PQ | V | `src/lib/validations/role.ts` | `RoleSchema` |
| [`src/actions/ai-assets-confirm.ts:21`](../src/actions/ai-assets-confirm.ts#L21) | AI → TS | V | `src/lib/validations/asset.ts` | `SaveAssetSchema, SaveAssetCategorySchema` |
| [`src/actions/ai-assets-confirm.ts:22`](../src/actions/ai-assets-confirm.ts#L22) | AI → VT | V | `src/lib/validations/inventory.ts` | `InventoryCategorySchema` |
| [`src/actions/ai-assets-confirm.ts:23`](../src/actions/ai-assets-confirm.ts#L23) | AI → VTri | V | `src/lib/validations/location.ts` | `DeleteLocationSchema` |
| [`src/actions/ai-desk.ts:7`](../src/actions/ai-desk.ts#L7) | AI → KH | V | `src/lib/annual-plan.ts` | `annualCommand, annualSuggestedItem` |
| [`src/actions/ai-desk.ts:9`](../src/actions/ai-desk.ts#L9) | AI → KH | V | `src/lib/annual-plan-access.ts` | `AnnualError, readAnnualActor` |
| [`src/actions/ai-hr-read.ts:12`](../src/actions/ai-hr-read.ts#L12) | AI → VTri | V | `src/lib/location-tree.ts` | `locationPath, descendantIds` |
| [`src/actions/ai-hr-read.ts:13`](../src/actions/ai-hr-read.ts#L13) | AI → VTri | V | `src/lib/work-location.ts` | `isAvailableWorkLocation` |
| [`src/actions/ai-hr-read.ts:14`](../src/actions/ai-hr-read.ts#L14) | AI → NS | V | `src/lib/employee-manager-resolution.ts` | `createManagerResolver, loadManagerGraph` |
| [`src/actions/ai-hr-read.ts:17`](../src/actions/ai-hr-read.ts#L17) | AI → QT | V | `src/lib/workflow-access.ts` | `assigneeIssue` |
| [`src/actions/ai-hr-read.ts:20`](../src/actions/ai-hr-read.ts#L20) | AI → NS | V | `src/lib/hr-overview.ts` | `getHrOverviewData` |
| [`src/actions/ai-hr-read.ts:21`](../src/actions/ai-hr-read.ts#L21) | AI → NS | V | `src/lib/employee-gender.ts` | `employeeGenderLabel` |
| [`src/actions/ai-hr-write.ts:12`](../src/actions/ai-hr-write.ts#L12) | AI → NS | V | `src/lib/validations/user.ts` | `CreateEmployeeSchema, UpdateEmployeeSchema` |
| [`src/actions/ai-hr-write.ts:13`](../src/actions/ai-hr-write.ts#L13) | AI → NS | V | `src/lib/validations/department.ts` | `CreateDepartmentSchema, UpdateDepartmentSchema` |
| [`src/actions/ai-hr-write.ts:15`](../src/actions/ai-hr-write.ts#L15) | AI → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/actions/ai-hr-write.ts:16`](../src/actions/ai-hr-write.ts#L16) | AI → VTri | V | `src/lib/work-location.ts` | `isAvailableWorkLocation, WorkLocationError` |
| [`src/actions/ai-hr-write.ts:17`](../src/actions/ai-hr-write.ts#L17) | AI → NS | V | `src/lib/employee-gender.ts` | `employeeGenderLabel` |
| [`src/actions/ai-inventory-receipt.ts:12`](../src/actions/ai-inventory-receipt.ts#L12) | AI → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/actions/ai-inventory-receipt.ts:13`](../src/actions/ai-inventory-receipt.ts#L13) | AI → VT | V | `src/lib/validations/inventory.ts` | `InventoryCategorySchema, InventoryItemSchema, InventoryTransactionSchema` |
| [`src/actions/ai-inventory.ts:11`](../src/actions/ai-inventory.ts#L11) | AI → VT | V | `src/lib/validations/inventory.ts` | `InventoryItemSchema, InventoryTransactionSchema` |
| [`src/actions/ai-inventory.ts:12`](../src/actions/ai-inventory.ts#L12) | AI → VT | V | `src/lib/inventory.ts` | `INVENTORY_LABELS, inventorySources` |
| [`src/actions/ai-library-extension.ts:10`](../src/actions/ai-library-extension.ts#L10) | AI → TL | V | `src/lib/document-library.ts` | `documentAreas, documentReadScope` |
| [`src/actions/ai-library.ts:11`](../src/actions/ai-library.ts#L11) | AI → TL | V | `src/lib/document-library.ts` | `documentAreas, documentFilename` |
| [`src/actions/ai-library.ts:21`](../src/actions/ai-library.ts#L21) | AI → TL | V | `src/lib/weekly-workbook.ts` | `inspectWeeklyWorkbook, rollWeeklyWorkbook, WeeklyWorkbookError` |
| [`src/actions/ai-payment.ts:7`](../src/actions/ai-payment.ts#L7) | AI → KT | V | `src/lib/payment-request.ts` | `editablePayment` |
| [`src/actions/ai-support-task.ts:5`](../src/actions/ai-support-task.ts#L5) | AI → CV | V | `src/lib/support-task.ts` | `availableAcceptanceModes, TASK_EVENTS, TASK_STATUS, taskActionAvailability` |
| [`src/actions/ai-support-task.ts:8`](../src/actions/ai-support-task.ts#L8) | AI → CV | V | `src/lib/support-task-access.ts` | `taskActor, resolveTaskDraft, accountTaskWhere, TaskError` |
| [`src/actions/ai-support-task.ts:15`](../src/actions/ai-support-task.ts#L15) | AI → CV | V | `src/lib/support-target-search.ts` | `matchesSupportTarget` |
| [`src/actions/ai-workflow.ts:9`](../src/actions/ai-workflow.ts#L9) | AI → QT | V | `src/lib/validations/workflow.ts` | `WorkflowCommandSchema, WorkflowCommandInput` |
| [`src/actions/ai-workflow.ts:15`](../src/actions/ai-workflow.ts#L15) | AI → QT | V | `src/lib/workflow-access.ts` | `canDesignWorkflowTemplates, assigneeIssue, canWorkflow, workflowAccountWhere, workflowRecordScope` |
| [`src/actions/ai-workflow.ts:18`](../src/actions/ai-workflow.ts#L18) | AI → QT | V | `src/lib/workflow-qr-signature.ts` | `isWorkflowQrSignatureEvent, requiresWorkflowQrSignature, workflowQrSignatureActionLabel` |
| [`src/actions/ai-workflow.ts:19`](../src/actions/ai-workflow.ts#L19) | AI → QT | V | `src/lib/workflow-record-progress.ts` | `workflowAnswerEntries, workflowHistoryFormAnswers, workflowHistoryText` |
| [`src/actions/ai-workflow.ts:20`](../src/actions/ai-workflow.ts#L20) | AI → QT | V | `src/lib/workflow-labels.ts` | `WORKFLOW_EVENTS` |
| [`src/actions/ai.ts:28`](../src/actions/ai.ts#L28) | AI → TS | V | `src/lib/validations/asset.ts` | `SaveAssetSchema` |
| [`src/actions/ai.ts:29`](../src/actions/ai.ts#L29) | AI → VTri | V | `src/lib/validations/location.ts` | `LocationFormSchema, LOCATION_TYPES` |
| [`src/actions/ai.ts:30`](../src/actions/ai.ts#L30) | AI → TS | V | `src/lib/asset-labels.ts` | `ASSET_CONDITIONS, ASSET_USAGES` |
| [`src/actions/ai.ts:31`](../src/actions/ai.ts#L31) | AI → VTri | V | `src/lib/location-tree.ts` | `descendantIds, locationPath` |
| [`src/actions/annual-plan-ai.ts:9`](../src/actions/annual-plan-ai.ts#L9) | KH → AI | V | `src/lib/ai-config.ts` | `AI_LIMITS` |
| [`src/actions/annual-plan-ai.ts:10`](../src/actions/annual-plan-ai.ts#L10) | KH → AI | V | `src/lib/ai-connection.ts` | `readAiConnection` |
| [`src/actions/annual-plan-ai.ts:11`](../src/actions/annual-plan-ai.ts#L11) | KH → AI | V | `src/lib/ai-model-call.ts` | `AiError, auditData, callAiProvider, modelText, reserveAiRequest` |
| [`src/actions/annual-plan-ai.ts:12`](../src/actions/annual-plan-ai.ts#L12) | KH → AI | V | `src/lib/validations/ai-settings.ts` | `AiConnectionError` |
| [`src/actions/contract-ai.ts:7`](../src/actions/contract-ai.ts#L7) | HD → AI | V | `src/lib/ai-attachment-parser.ts` | `parseAttachment` |
| [`src/actions/contract-ai.ts:8`](../src/actions/contract-ai.ts#L8) | HD → AI | V | `src/lib/ai-document-runtime.ts` | `runDocumentWorker` |
| [`src/actions/contract-ai.ts:9`](../src/actions/contract-ai.ts#L9) | HD → AI | V | `src/lib/ai-connection.ts` | `readAiConnection` |
| [`src/actions/contract-ai.ts:10`](../src/actions/contract-ai.ts#L10) | HD → AI | V | `src/lib/ai-model-call.ts` | `AiError, auditData, callAiProvider, modelText, reserveAiRequest` |
| [`src/actions/contract-ai.ts:11`](../src/actions/contract-ai.ts#L11) | HD → AI | V | `src/lib/validations/ai-settings.ts` | `AiConnectionError` |
| [`src/actions/payment-request.ts:17`](../src/actions/payment-request.ts#L17) | KT → AI | V | `src/lib/ai-model-call.ts` | `AiError` |
| [`src/components/ai/AiAssistant.tsx:40`](../src/components/ai/AiAssistant.tsx#L40) | AI → CV | V | `src/lib/task-navigation.ts` | `dashboardTaskReturnHref` |
| [`src/components/ai/AiAssistant.tsx:42`](../src/components/ai/AiAssistant.tsx#L42) | AI → CV | V | `src/lib/support-task.ts` | `TASK_EVENTS` |
| [`src/components/ai/AiDeskExtension.tsx:8`](../src/components/ai/AiDeskExtension.tsx#L8) | AI → KH | T | `src/lib/annual-plan.ts` | `AnnualPlanDetail` |
| [`src/components/ai/AiPaymentExtension.tsx:16`](../src/components/ai/AiPaymentExtension.tsx#L16) | AI → KT | V | `src/lib/payment-request.ts` | `submissionIssue` |
| [`src/components/ai/AiSupportTicket.tsx:7`](../src/components/ai/AiSupportTicket.tsx#L7) | AI → CV | V | `src/lib/support-task.ts` | `acceptanceLabels, TaskAcceptance` |
| [`src/components/ai/AiWorkflowProposal.tsx:9`](../src/components/ai/AiWorkflowProposal.tsx#L9) | AI → QT | V | `src/lib/workflow-labels.ts` | `workflowCommandTones` |
| [`src/lib/ai-asset-extension-server.ts:10`](../src/lib/ai-asset-extension-server.ts#L10) | AI → TS | V | `src/lib/validations/asset.ts` | `SaveAssetSchema, SaveAssetCategorySchema` |
| [`src/lib/ai-asset-extension-server.ts:11`](../src/lib/ai-asset-extension-server.ts#L11) | AI → VT | V | `src/lib/validations/inventory.ts` | `InventoryCategorySchema` |
| [`src/lib/ai-asset-extension-server.ts:14`](../src/lib/ai-asset-extension-server.ts#L14) | AI → TS | V | `src/lib/asset-labels.ts` | `ASSET_CONDITIONS, ASSET_USAGES` |
| [`src/lib/ai-asset-extension.ts:4`](../src/lib/ai-asset-extension.ts#L4) | AI → TS | V | `src/lib/validations/asset.ts` | `assetFinanceFields` |
| [`src/lib/ai-asset-extension.ts:5`](../src/lib/ai-asset-extension.ts#L5) | AI → TS | V | `src/lib/asset-labels.ts` | `ASSET_CONDITIONS, ASSET_USAGES` |
| [`src/lib/ai-chat-server.ts:4`](../src/lib/ai-chat-server.ts#L4) | AI → CV | V | `src/lib/support-task-access.ts` | `taskActor, taskScope` |
| [`src/lib/ai-chat-server.ts:8`](../src/lib/ai-chat-server.ts#L8) | AI → TL | V | `src/lib/document-library.ts` | `documentAreas, documentReadScope` |
| [`src/lib/ai-chat-server.ts:11`](../src/lib/ai-chat-server.ts#L11) | AI → QT | V | `src/lib/workflow-access.ts` | `canDesignWorkflowTemplates, workflowRecordScope` |
| [`src/lib/ai-desk-inbox.ts:4`](../src/lib/ai-desk-inbox.ts#L4) | AI → KH | V | `src/lib/annual-plan-access.ts` | `annualNoticeScope` |
| [`src/lib/ai-desk-inbox.ts:5`](../src/lib/ai-desk-inbox.ts#L5) | AI → CV | V | `src/lib/support-task-access.ts` | `taskActor` |
| [`src/lib/ai-desk-inbox.ts:8`](../src/lib/ai-desk-inbox.ts#L8) | AI → KT | V | `src/lib/payment-request-access.ts` | `paymentSopScope, pendingPaymentReview` |
| [`src/lib/ai-desk-server.ts:5`](../src/lib/ai-desk-server.ts#L5) | AI → KH | V | `src/lib/annual-plan.ts` | `annualCommand, AnnualPlanCommand, AnnualPlanDetail, AnnualResult` |
| [`src/lib/ai-desk-server.ts:6`](../src/lib/ai-desk-server.ts#L6) | AI → KH | V | `src/lib/annual-plan-access.ts` | `AnnualError, readAnnualHistory, annualAccessMap, canReadReviewedPlan, eligiblePersonWhere, readAnnualActor, visiblePlanScope` |
| [`src/lib/ai-desk-server.ts:22`](../src/lib/ai-desk-server.ts#L22) | AI → CV | V | `src/lib/support-task-access.ts` | `taskActor, taskScope` |
| [`src/lib/ai-desk-server.ts:24`](../src/lib/ai-desk-server.ts#L24) | AI → QT | V | `src/lib/workflow-access.ts` | `canWorkflow, workflowRecordScope` |
| [`src/lib/ai-desk-server.ts:25`](../src/lib/ai-desk-server.ts#L25) | AI → KT | V | `src/lib/payment-request-access.ts` | `readablePaymentRequest` |
| [`src/lib/ai-desk.ts:2`](../src/lib/ai-desk.ts#L2) | AI → KH | V | `src/lib/annual-plan-ai.ts` | `annualPlanSuggestions` |
| [`src/lib/ai-hr-write.ts:4`](../src/lib/ai-hr-write.ts#L4) | AI → NS | V | `src/lib/validations/user.ts` | `EmployeeFieldsSchema` |
| [`src/lib/ai-hr-write.ts:5`](../src/lib/ai-hr-write.ts#L5) | AI → NS | V | `src/lib/validations/department.ts` | `CreateDepartmentSchema` |
| [`src/lib/ai-inventory-receipt.ts:2`](../src/lib/ai-inventory-receipt.ts#L2) | AI → VT | V | `src/lib/validations/inventory.ts` | `InventoryItemSchema, InventoryKindSchema, InventoryTransactionSchema` |
| [`src/lib/ai-inventory-tools.ts:2`](../src/lib/ai-inventory-tools.ts#L2) | AI → VT | V | `src/lib/validations/inventory.ts` | `InventoryItemSchema, InventoryTransactionSchema, InventoryQuerySchema, INVENTORY_OPERATIONS` |
| [`src/lib/ai-library-extension-server.ts:10`](../src/lib/ai-library-extension-server.ts#L10) | AI → TL | V | `src/lib/document-library.ts` | `documentAreas, documentReadScope` |
| [`src/lib/ai-library-extension.ts:4`](../src/lib/ai-library-extension.ts#L4) | AI → TL | V | `src/lib/document-library.ts` | `documentAreas` |
| [`src/lib/ai-library.ts:3`](../src/lib/ai-library.ts#L3) | AI → TL | V | `src/lib/document-library.ts` | `documentAreas` |
| [`src/lib/ai-payment-server.ts:18`](../src/lib/ai-payment-server.ts#L18) | AI → KT | V | `src/lib/payment-invoice-extraction.ts` | `extractPaymentInvoices` |
| [`src/lib/ai-payment-server.ts:19`](../src/lib/ai-payment-server.ts#L19) | AI → KT | V | `src/lib/payment-request.ts` | `editablePayment, paymentStatusLabels, PaymentRequestStatus` |
| [`src/lib/ai-payment-server.ts:20`](../src/lib/ai-payment-server.ts#L20) | AI → KT | V | `src/lib/payment-request-access.ts` | `pendingPaymentReview, readablePaymentRequest` |
| [`src/lib/ai-payment.ts:3`](../src/lib/ai-payment.ts#L3) | AI → KT | V | `src/lib/payment-request.ts` | `lineSchema, paymentId` |
| [`src/lib/ai-pilot-tools.ts:3`](../src/lib/ai-pilot-tools.ts#L3) | AI → TS | V | `src/lib/validations/asset.ts` | `SaveAssetSchema` |
| [`src/lib/ai-pilot-tools.ts:4`](../src/lib/ai-pilot-tools.ts#L4) | AI → VTri | V | `src/lib/validations/location.ts` | `LocationFormSchema` |
| [`src/lib/ai-pilot-tools.ts:6`](../src/lib/ai-pilot-tools.ts#L6) | AI → VTri | T | `src/lib/location-tree.ts` | `LocationRow` |
| [`src/lib/ai-support-task.ts:2`](../src/lib/ai-support-task.ts#L2) | AI → CV | V | `src/lib/support-task.ts` | `TaskCreationFields, TaskFields, TaskListSchema, TaskMutationSchema` |
| [`src/lib/ai-workflow.ts:4`](../src/lib/ai-workflow.ts#L4) | AI → QT | V | `src/lib/validations/workflow.ts` | `WorkflowCommandSchema, WorkflowDiagramTemplateSchema, WorkflowDraftSchema, WorkflowTemplateCommandSchema` |
| [`src/lib/ai-workflow.ts:6`](../src/lib/ai-workflow.ts#L6) | AI → QT | V | `src/lib/workflow-access.ts` | `canDesignWorkflowTemplates, canWorkflow` |
| [`src/lib/contract-ai-extract.ts:2`](../src/lib/contract-ai-extract.ts#L2) | HD → AI | V | `src/lib/ai-config.ts` | `AI_LIMITS` |
| [`src/lib/contract-ai-extract.ts:3`](../src/lib/contract-ai-extract.ts#L3) | HD → AI | V | `src/lib/validations/ai-governance.ts` | `CONTRACT_AI_GUIDES` |
| [`src/lib/payment-invoice-extraction.ts:9`](../src/lib/payment-invoice-extraction.ts#L9) | KT → AI | V | `src/lib/ai-model-call.ts` | `AiError, auditData, callAiProvider, modelText, reserveAiRequest` |
| [`src/lib/payment-invoice-extraction.ts:16`](../src/lib/payment-invoice-extraction.ts#L16) | KT → AI | V | `src/lib/validations/ai-settings.ts` | `AiConnectionError` |
| [`src/lib/payment-invoice-extraction.ts:17`](../src/lib/payment-invoice-extraction.ts#L17) | KT → AI | V | `src/lib/ai-connection.ts` | `readAiConnection` |
| [`src/lib/payment-invoice-extraction.ts:18`](../src/lib/payment-invoice-extraction.ts#L18) | KT → AI | V | `src/lib/ai-config.ts` | `AI_LIMITS` |
| [`src/lib/payment-invoice-extraction.ts:19`](../src/lib/payment-invoice-extraction.ts#L19) | KT → AI | V | `src/lib/ai-attachment-parser.ts` | `parseAttachment, AttachmentError` |

<a id="nhom-N"></a>

### N · Tra cứu, kiểm tra và dữ liệu nghiệp vụ (37)

Kiểm tra chủ sở hữu của kiểu, nhãn và quy tắc. Ưu tiên tái dùng qua đầu vào đã xác định. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/annual-plan.ts:10`](../src/actions/annual-plan.ts#L10) | KH → TL | V | `src/lib/document-library.ts` | `documentReadScope` |
| [`src/actions/asset.ts:10`](../src/actions/asset.ts#L10) | TS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/actions/contract-files.ts:9`](../src/actions/contract-files.ts#L9) | HD → TL | V | `src/lib/document-library.ts` | `documentAreas` |
| [`src/actions/employee.ts:8`](../src/actions/employee.ts#L8) | NS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/actions/employee.ts:9`](../src/actions/employee.ts#L9) | NS → VTri | V | `src/lib/work-location.ts` | `isAvailableWorkLocation, WorkLocationError` |
| [`src/actions/employee.ts:10`](../src/actions/employee.ts#L10) | NS → VTri | V | `src/lib/validations/location.ts` | `AssignEmployeeLocationSchema` |
| [`src/actions/inventory.ts:9`](../src/actions/inventory.ts#L9) | VT → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/actions/support-task.ts:42`](../src/actions/support-task.ts#L42) | CV → NS | V | `src/lib/employee-manager-resolution.ts` | `loadManagerGraph, createManagerResolver` |
| [`src/app/(dashboard)/asset-management/page.tsx:6`](../src/app/%28dashboard%29/asset-management/page.tsx#L6) | TS → TL | V | `src/lib/document-library.ts` | `documentAreas` |
| [`src/app/(dashboard)/employees/page.tsx:8`](../src/app/%28dashboard%29/employees/page.tsx#L8) | NS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/app/(dashboard)/employees/page.tsx:9`](../src/app/%28dashboard%29/employees/page.tsx#L9) | NS → VTri | V | `src/lib/work-location.ts` | `isAvailableWorkLocation` |
| [`src/components/annual-plans/AnnualLinkedWorkflows.tsx:9`](../src/components/annual-plans/AnnualLinkedWorkflows.tsx#L9) | KH → QT | V | `src/lib/workflow-labels.ts` | `WORKFLOW_STATUS` |
| [`src/components/assets/AssetDetailEditor.tsx:9`](../src/components/assets/AssetDetailEditor.tsx#L9) | TS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/components/assets/AssetForm.tsx:13`](../src/components/assets/AssetForm.tsx#L13) | TS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/components/assets/AssetInlineEditor.tsx:13`](../src/components/assets/AssetInlineEditor.tsx#L13) | TS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/components/employees/EmployeeManager.tsx:31`](../src/components/employees/EmployeeManager.tsx#L31) | NS → TK | V | `src/lib/username.ts` | `usernameBase` |
| [`src/components/locations/LocationAssets.tsx:14`](../src/components/locations/LocationAssets.tsx#L14) | VTri → TS | V | `src/lib/asset-labels.ts` | `ASSET_CONDITIONS` |
| [`src/components/locations/LocationAssets.tsx:15`](../src/components/locations/LocationAssets.tsx#L15) | VTri → TS | V | `src/lib/asset-location.ts` | `isAvailableAssetLocation, AssetLocation, LocationAsset` |
| [`src/components/office-3d/building/RoomOverviewPanel.tsx:8`](../src/components/office-3d/building/RoomOverviewPanel.tsx#L8) | 3D → TS | V | `src/lib/asset-labels.ts` | `ASSET_CONDITIONS` |
| [`src/components/office-3d/building/RoomPointPanel.tsx:14`](../src/components/office-3d/building/RoomPointPanel.tsx#L14) | 3D → VTri | T | `src/lib/location-tree.ts` | `LocationRow` |
| [`src/components/office-3d/building/RoomPointPanel.tsx:15`](../src/components/office-3d/building/RoomPointPanel.tsx#L15) | 3D → VTri | T | `src/lib/work-location.ts` | `LocationEmployee` |
| [`src/components/office-3d/hcns/RoomFurniture.tsx:5`](../src/components/office-3d/hcns/RoomFurniture.tsx#L5) | 3D → TS | T | `src/lib/asset-location.ts` | `LocationAsset` |
| [`src/components/profile/ProfileManager.tsx:3`](../src/components/profile/ProfileManager.tsx#L3) | CN → NS | V | `src/lib/employee-gender.ts` | `employeeGenderLabel` |
| [`src/components/tasks/desk-inbox.ts:1`](../src/components/tasks/desk-inbox.ts#L1) | CV → KH | T | `src/lib/annual-plan.ts` | `AnnualResult, AnnualWorkList, AnnualWorkRow` |
| [`src/lib/annual-linked-workflows.ts:3`](../src/lib/annual-linked-workflows.ts#L3) | KH → QT | V | `src/lib/workflow-access.ts` | `workflowRecordScope` |
| [`src/lib/annual-linked-workflows.ts:4`](../src/lib/annual-linked-workflows.ts#L4) | KH → QT | V | `src/lib/workflow-period.ts` | `REQUESTED_MONTH_KEY, requestedWorkflowMonth` |
| [`src/lib/contract-files.ts:12`](../src/lib/contract-files.ts#L12) | HD → TL | V | `src/lib/document-library.ts` | `documentFilename, documentReadScope` |
| [`src/lib/contract-files.ts:13`](../src/lib/contract-files.ts#L13) | HD → TL | V | `src/lib/document-storage.ts` | `readDocument` |
| [`src/lib/hr-mutations.ts:7`](../src/lib/hr-mutations.ts#L7) | NS → TK | V | `src/lib/account-defaults.ts` | `allocateUsername, defaultRole` |
| [`src/lib/hr-mutations.ts:10`](../src/lib/hr-mutations.ts#L10) | NS → VTri | V | `src/lib/work-location.ts` | `assertWorkLocationChange, isAvailableWorkLocation, WorkLocationError` |
| [`src/lib/hr-mutations.ts:11`](../src/lib/hr-mutations.ts#L11) | NS → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/lib/office-3d/building-mapping.ts:9`](../src/lib/office-3d/building-mapping.ts#L9) | 3D → VTri | V | `src/lib/location-tree.ts` | `locationPath` |
| [`src/lib/office-3d/building-mapping.ts:76`](../src/lib/office-3d/building-mapping.ts#L76) | 3D → TS | T | `src/lib/asset-location.ts` | `LocationAsset` |
| [`src/lib/office-3d/equipment-layout.ts:1`](../src/lib/office-3d/equipment-layout.ts#L1) | 3D → TS | T | `src/lib/asset-location.ts` | `LocationAsset` |
| [`src/lib/office-3d/hcns-layout.ts:2`](../src/lib/office-3d/hcns-layout.ts#L2) | 3D → TS | T | `src/lib/asset-location.ts` | `LocationAsset` |
| [`src/lib/payment-request-access.ts:4`](../src/lib/payment-request-access.ts#L4) | KT → QT | V | `src/lib/workflow-access.ts` | `canWorkflow, workflowRecordScope` |
| [`src/lib/support-task-access.ts:1`](../src/lib/support-task-access.ts#L1) | CV → NS | V | `src/lib/employee-manager-resolution.ts` | `loadManagerGraph, createManagerResolver` |

<a id="nhom-P"></a>

### P · Danh mục quyền và truy cập hệ thống (29)

Đối chiếu danh mục quyền được phép dùng chung, không nhân bản mã quyền. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/actions/ai-admin-extension.ts:11`](../src/actions/ai-admin-extension.ts#L11) | AI → PQ | V | `src/lib/role-catalog.ts` | `ROLE_MODULES` |
| [`src/actions/ai-governance.ts:9`](../src/actions/ai-governance.ts#L9) | AI → PQ | V | `src/lib/role-catalog.ts` | `canAi, canAdministerAi, AiAction` |
| [`src/actions/ai-settings.ts:10`](../src/actions/ai-settings.ts#L10) | AI → PQ | V | `src/lib/role-catalog.ts` | `canManageAiConnections` |
| [`src/actions/contract-review.ts:12`](../src/actions/contract-review.ts#L12) | HD → PQ | V | `src/lib/role-catalog.ts` | `contractActions` |
| [`src/actions/workflow.ts:5`](../src/actions/workflow.ts#L5) | QT → PQ | V | `src/lib/role-catalog.ts` | `workflowActions` |
| [`src/app/(dashboard)/accounts/page.tsx:5`](../src/app/%28dashboard%29/accounts/page.tsx#L5) | TK → TH | V | `src/lib/system-access.ts` | `systemAccess` |
| [`src/app/(dashboard)/page.tsx:5`](../src/app/%28dashboard%29/page.tsx#L5) | TH → PQ | V | `src/lib/role-catalog.ts` | `canAnnualPlan` |
| [`src/app/(dashboard)/tasks/overview/page.tsx:13`](../src/app/%28dashboard%29/tasks/overview/page.tsx#L13) | CV → PQ | V | `src/lib/role-catalog.ts` | `canAnnualPlan` |
| [`src/components/layout/Sidebar.tsx:12`](../src/components/layout/Sidebar.tsx#L12) | TH → PQ | V | `src/lib/role-catalog.ts` | `canAdministerAi, canAnnualPlan` |
| [`src/components/tasks/TaskWorkPage.tsx:9`](../src/components/tasks/TaskWorkPage.tsx#L9) | CV → PQ | V | `src/lib/role-catalog.ts` | `canAnnualPlan` |
| [`src/components/workflows/WorkflowDetail.tsx:15`](../src/components/workflows/WorkflowDetail.tsx#L15) | QT → PQ | V | `src/lib/role-catalog.ts` | `canWorkflow` |
| [`src/components/workflows/WorkflowWorkspace.tsx:11`](../src/components/workflows/WorkflowWorkspace.tsx#L11) | QT → PQ | V | `src/lib/role-catalog.ts` | `canWorkflow` |
| [`src/lib/account-session.ts:3`](../src/lib/account-session.ts#L3) | Core → PQ | V | `src/lib/role-catalog.ts` | `permissionLevels, workflowActions, aiActions, annualPlanActions, contractActions` |
| [`src/lib/ai-admin-extension-server.ts:6`](../src/lib/ai-admin-extension-server.ts#L6) | AI → PQ | V | `src/lib/role-catalog.ts` | `aiActions, annualPlanActions, contractActions, workflowActions, permissionLevels, ROLE_MODULES, LEVEL_LABELS` |
| [`src/lib/ai-admin-extension.ts:3`](../src/lib/ai-admin-extension.ts#L3) | AI → PQ | V | `src/lib/role-catalog.ts` | `AI_LABELS, ANNUAL_PLAN_LABELS, CONTRACT_LABELS, WORKFLOW_LABELS, canAi, ROLE_MODULES` |
| [`src/lib/ai-chat-server.ts:13`](../src/lib/ai-chat-server.ts#L13) | AI → PQ | V | `src/lib/role-catalog.ts` | `aiActions, annualPlanActions, contractActions, workflowActions` |
| [`src/lib/ai-hr-read.ts:3`](../src/lib/ai-hr-read.ts#L3) | AI → PQ | V | `src/lib/role-catalog.ts` | `canWorkflow` |
| [`src/lib/annual-linked-workflows.ts:2`](../src/lib/annual-linked-workflows.ts#L2) | KH → PQ | V | `src/lib/role-catalog.ts` | `workflowActions, canWorkflow` |
| [`src/lib/auth.ts:8`](../src/lib/auth.ts#L8) | Core → PQ | T | `src/lib/role-catalog.ts` | `ContractAction` |
| [`src/lib/auth.ts:10`](../src/lib/auth.ts#L10) | Core → PQ | T | `src/lib/role-catalog.ts` | `AnnualPlanAction` |
| [`src/lib/auth.ts:12`](../src/lib/auth.ts#L12) | Core → PQ | T | `src/lib/role-catalog.ts` | `AiAction` |
| [`src/lib/auth.ts:13`](../src/lib/auth.ts#L13) | Core → PQ | T | `src/lib/role-catalog.ts` | `WorkflowAction` |
| [`src/lib/contract-access.ts:3`](../src/lib/contract-access.ts#L3) | HD → PQ | T | `src/lib/role-catalog.ts` | `ContractAction` |
| [`src/lib/contract-approval.ts:1`](../src/lib/contract-approval.ts#L1) | HD → PQ | T | `src/lib/role-catalog.ts` | `ContractAction` |
| [`src/lib/notification-access.ts:6`](../src/lib/notification-access.ts#L6) | TB → PQ | V | `src/lib/role-catalog.ts` | `canAnnualPlan` |
| [`src/lib/rbac-server.ts:3`](../src/lib/rbac-server.ts#L3) | Core → PQ | V | `src/lib/role-catalog.ts` | `permissionLevels, PermissionGrant` |
| [`src/lib/system-access.ts:3`](../src/lib/system-access.ts#L3) | TH → PQ | V | `src/lib/role-catalog.ts` | `canAdministerAi` |
| [`src/lib/workflow-access.ts:3`](../src/lib/workflow-access.ts#L3) | QT → PQ | V | `src/lib/role-catalog.ts` | `canWorkflow, workflowActions, WorkflowAction` |
| [`src/lib/workflow-access.ts:8`](../src/lib/workflow-access.ts#L8) | QT → PQ | V | `src/lib/role-catalog.ts` | `canWorkflow` |

<a id="nhom-S"></a>

### S · Tổng hợp, menu, thông báo và báo cáo (29)

Giữ các trang tổng hợp và điều phối đúng phạm vi tài khoản. Kiểm tra phụ thuộc ngược. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/app/(dashboard)/page.tsx:3`](../src/app/%28dashboard%29/page.tsx#L3) | TH → TL | V | `src/lib/document-library.ts` | `documentAreas` |
| [`src/app/(dashboard)/page.tsx:6`](../src/app/%28dashboard%29/page.tsx#L6) | TH → KH | V | `src/actions/annual-plan.ts` | `getAnnualWorkList` |
| [`src/app/(dashboard)/page.tsx:7`](../src/app/%28dashboard%29/page.tsx#L7) | TH → CV | V | `src/components/tasks/desk-inbox.ts` | `deskInbox` |
| [`src/app/(dashboard)/page.tsx:9`](../src/app/%28dashboard%29/page.tsx#L9) | TH → CV | V | `src/components/tasks/DashboardTaskSummary.tsx` | `DashboardTaskSummary` |
| [`src/app/(dashboard)/page.tsx:10`](../src/app/%28dashboard%29/page.tsx#L10) | TH → AI | V | `src/components/ai/AiAssistant.tsx` | `AiAssistant` |
| [`src/app/(dashboard)/page.tsx:11`](../src/app/%28dashboard%29/page.tsx#L11) | TH → AI | V | `src/lib/ai-connection.ts` | `aiConnectionView` |
| [`src/app/(dashboard)/page.tsx:12`](../src/app/%28dashboard%29/page.tsx#L12) | TH → AI | V | `src/lib/ai-pilot.ts` | `canUseAiChat` |
| [`src/app/(dashboard)/settings/ai/page.tsx:3`](../src/app/%28dashboard%29/settings/ai/page.tsx#L3) | TH → AI | V | `src/actions/ai-settings.ts` | `getAiConnections` |
| [`src/app/(dashboard)/settings/ai/page.tsx:5`](../src/app/%28dashboard%29/settings/ai/page.tsx#L5) | TH → AI | V | `src/components/ai/AiGovernance.tsx` | `AiGovernance` |
| [`src/app/(dashboard)/settings/ai/page.tsx:6`](../src/app/%28dashboard%29/settings/ai/page.tsx#L6) | TH → AI | V | `src/actions/ai-governance.ts` | `getAiGovernance` |
| [`src/components/layout/AppLayout.tsx:1`](../src/components/layout/AppLayout.tsx#L1) | TH → HD | V | `src/lib/contract-access.ts` | `hasContractRecords` |
| [`src/components/layout/AppLayout.tsx:5`](../src/components/layout/AppLayout.tsx#L5) | TH → CV | V | `src/components/tasks/TaskDraftProvider.tsx` | `TaskDraftProvider` |
| [`src/components/layout/Header.tsx:11`](../src/components/layout/Header.tsx#L11) | TH → CV | V | `src/lib/task-navigation.ts` | `taskNotificationReturnHref` |
| [`src/components/tasks/desk-inbox.ts:2`](../src/components/tasks/desk-inbox.ts#L2) | CV → TH | T | `src/lib/dashboard-inbox.ts` | `DashboardInbox` |
| [`src/lib/ai-admin-extension-server.ts:16`](../src/lib/ai-admin-extension-server.ts#L16) | AI → TB | V | `src/lib/notification-access.ts` | `notificationAccess` |
| [`src/lib/ai-desk-inbox.ts:7`](../src/lib/ai-desk-inbox.ts#L7) | AI → TH | V | `src/lib/dashboard-inbox.ts` | `flowSelect, flowSteps, inboxScopes, taskSelect, ticketStep` |
| [`src/lib/dashboard-inbox.ts:3`](../src/lib/dashboard-inbox.ts#L3) | TH → HD | V | `src/lib/contract-access.ts` | `contractScopes` |
| [`src/lib/dashboard-inbox.ts:4`](../src/lib/dashboard-inbox.ts#L4) | TH → HD | V | `src/lib/contract.ts` | `CONTRACT_STATUS, ContractStatus` |
| [`src/lib/dashboard-inbox.ts:6`](../src/lib/dashboard-inbox.ts#L6) | TH → CV | V | `src/lib/support-task-access.ts` | `actionableTasks, personalTaskRoles, taskActor, taskButtons, taskButtonFields, taskScope, TaskActor` |
| [`src/lib/dashboard-inbox.ts:7`](../src/lib/dashboard-inbox.ts#L7) | TH → CV | V | `src/lib/support-task.ts` | `canTask, TASK_STATUS` |
| [`src/lib/dashboard-inbox.ts:8`](../src/lib/dashboard-inbox.ts#L8) | TH → QT | V | `src/lib/workflow-access.ts` | `canWorkflow, workflowParticipantScope` |
| [`src/lib/dashboard-inbox.ts:9`](../src/lib/dashboard-inbox.ts#L9) | TH → QT | V | `src/lib/workflow-labels.ts` | `WORKFLOW_STATUS` |
| [`src/lib/dashboard-inbox.ts:10`](../src/lib/dashboard-inbox.ts#L10) | TH → KT | V | `src/lib/payment-request-access.ts` | `paymentSopScope, pendingPaymentReview` |
| [`src/lib/dashboard-inbox.ts:11`](../src/lib/dashboard-inbox.ts#L11) | TH → KT | V | `src/lib/payment-request.ts` | `paymentStatusLabels, PaymentRequestStatus` |
| [`src/lib/notification-access.ts:2`](../src/lib/notification-access.ts#L2) | TB → HD | V | `src/lib/contract-access.ts` | `contractScopes` |
| [`src/lib/notification-access.ts:4`](../src/lib/notification-access.ts#L4) | TB → KT | V | `src/lib/payment-request-access.ts` | `pendingPaymentReview, readablePaymentRequest` |
| [`src/lib/notification-access.ts:5`](../src/lib/notification-access.ts#L5) | TB → KH | V | `src/lib/annual-plan-access.ts` | `annualNoticeScope` |
| [`src/lib/notification-access.ts:7`](../src/lib/notification-access.ts#L7) | TB → QT | V | `src/lib/workflow-access.ts` | `canWorkflow, workflowActor, workflowRecordScope` |
| [`src/lib/notification-access.ts:9`](../src/lib/notification-access.ts#L9) | TB → CV | V | `src/lib/support-task-access.ts` | `actionableTasks, taskActor, taskScope, TaskActor` |

<a id="nhom-U"></a>

### U · Dùng lại giao diện nghiệp vụ (28)

Giữ thành phần nghiệp vụ được phép nhúng. Chỉ chuyển phần trình bày trung tính sang giao diện chung. [↑ Danh mục](#danh-muc)

| Nơi dùng | Từ → đến | Loại | Tệp đích | Ký hiệu |
| --- | --- | --- | --- | --- |
| [`src/components/ai/AiAssistant.tsx:21`](../src/components/ai/AiAssistant.tsx#L21) | AI → TK | V | `src/components/accounts/AccountCredentials.tsx` | `AccountCredentials` |
| [`src/components/ai/AiAssistant.tsx:43`](../src/components/ai/AiAssistant.tsx#L43) | AI → CV | V | `src/components/tasks/TaskDetail.tsx` | `TaskDetail` |
| [`src/components/ai/AiAssistant.tsx:45`](../src/components/ai/AiAssistant.tsx#L45) | AI → TS | V | `src/components/assets/AssetForm.tsx` | `AssetForm` |
| [`src/components/ai/AiAssistant.tsx:46`](../src/components/ai/AiAssistant.tsx#L46) | AI → VT | V | `src/components/inventory/InventoryForms.tsx` | `InventoryItemForm` |
| [`src/components/ai/AiAssistant.tsx:47`](../src/components/ai/AiAssistant.tsx#L47) | AI → VT | V | `src/components/inventory/InventoryTransactionForm.tsx` | `InventoryTransactionForm` |
| [`src/components/ai/AiAssistant.tsx:48`](../src/components/ai/AiAssistant.tsx#L48) | AI → VTri | V | `src/components/locations/LocationForm.tsx` | `LocationForm` |
| [`src/components/ai/AiDeskExtension.tsx:13`](../src/components/ai/AiDeskExtension.tsx#L13) | AI → KH | V | `src/components/annual-plans/AnnualPlanSuggestions.tsx` | `SuggestionForm` |
| [`src/components/ai/AiInventoryReceiptCard.tsx:16`](../src/components/ai/AiInventoryReceiptCard.tsx#L16) | AI → VT | V | `src/components/inventory/InventoryForms.tsx` | `TextField, useDraftGuard` |
| [`src/components/ai/AiLibraryExtension.tsx:6`](../src/components/ai/AiLibraryExtension.tsx#L6) | AI → TL | V | `src/components/documents/MoveDocument.tsx` | `FolderChoices, FolderList` |
| [`src/components/ai/AiPaymentExtension.tsx:7`](../src/components/ai/AiPaymentExtension.tsx#L7) | AI → KT | V | `src/components/accounting/AccountingSopEditor.tsx` | `AccountingSopEditor` |
| [`src/components/ai/AiPaymentExtension.tsx:8`](../src/components/ai/AiPaymentExtension.tsx#L8) | AI → KT | V | `src/components/accounting/AccountingSopCatalog.tsx` | `SopDetail` |
| [`src/components/ai/AiPaymentExtension.tsx:9`](../src/components/ai/AiPaymentExtension.tsx#L9) | AI → KT | V | `src/components/accounting/PaymentPreview.tsx` | `PaymentEvidence, PaymentSlipPreview` |
| [`src/components/ai/AiPaymentExtension.tsx:10`](../src/components/ai/AiPaymentExtension.tsx#L10) | AI → KT | V | `src/components/accounting/PaymentRequestEditor.tsx` | `PaymentRequestEditor` |
| [`src/components/ai/AiPaymentExtension.tsx:11`](../src/components/ai/AiPaymentExtension.tsx#L11) | AI → KT | V | `src/components/accounting/PaymentReview.tsx` | `PaymentReview` |
| [`src/components/ai/AiPaymentExtension.tsx:12`](../src/components/ai/AiPaymentExtension.tsx#L12) | AI → KT | V | `src/components/accounting/PaymentRequestLayout.tsx` | `formatRequestMoney, PaymentStatus` |
| [`src/components/ai/AiSupportTicket.tsx:4`](../src/components/ai/AiSupportTicket.tsx#L4) | AI → CV | V | `src/components/tasks/TaskCreate.tsx` | `TaskCreate` |
| [`src/components/ai/AiSupportTicket.tsx:6`](../src/components/ai/AiSupportTicket.tsx#L6) | AI → CV | V | `src/components/tasks/TaskDraftProvider.tsx` | `useTaskDraft` |
| [`src/components/ai/AiWorkflowProposal.tsx:8`](../src/components/ai/AiWorkflowProposal.tsx#L8) | AI → QT | V | `src/components/workflows/WorkflowRunDiagram.tsx` | `templateNodeSubtitle, WorkflowRunDiagram` |
| [`src/components/employees/EmployeeManager.tsx:30`](../src/components/employees/EmployeeManager.tsx#L30) | NS → TK | V | `src/components/accounts/AccountCredentials.tsx` | `AccountCredentials` |
| [`src/components/office-3d/building/BuildingExplorer.tsx:5`](../src/components/office-3d/building/BuildingExplorer.tsx#L5) | 3D → VTri | V | `src/components/locations/LocationEditDialog.tsx` | `LocationEditDialog` |
| [`src/components/office-3d/building/ObjectEditDialog.tsx:8`](../src/components/office-3d/building/ObjectEditDialog.tsx#L8) | 3D → TS | V | `src/components/assets/AssetDetail.tsx` | `AssetDetail` |
| [`src/components/office-3d/building/ObjectEditDialog.tsx:10`](../src/components/office-3d/building/ObjectEditDialog.tsx#L10) | 3D → NS | V | `src/components/employees/EmployeeManager.tsx` | `EmployeeForm` |
| [`src/components/office-3d/building/ObjectEditDialog.tsx:11`](../src/components/office-3d/building/ObjectEditDialog.tsx#L11) | 3D → VTri | V | `src/components/locations/LocationEditDialog.tsx` | `LocationEditor` |
| [`src/components/office-3d/building/RoomOverviewPanel.tsx:7`](../src/components/office-3d/building/RoomOverviewPanel.tsx#L7) | 3D → TS | V | `src/components/assets/AssetCategoryIcon.tsx` | `AssetCategoryIcon` |
| [`src/components/office-3d/building/RoomPointPanel.tsx:11`](../src/components/office-3d/building/RoomPointPanel.tsx#L11) | 3D → VTri | V | `src/components/locations/LocationPeople.tsx` | `LocationPeople` |
| [`src/components/office-3d/building/RoomPointPanel.tsx:12`](../src/components/office-3d/building/RoomPointPanel.tsx#L12) | 3D → VTri | V | `src/components/locations/LocationAssets.tsx` | `LocationAssets` |
| [`src/components/office-3d/building/RoomPointPanel.tsx:13`](../src/components/office-3d/building/RoomPointPanel.tsx#L13) | 3D → VTri | V | `src/components/locations/LocationEditDialog.tsx` | `LocationEditDialog` |
| [`src/components/tasks/TaskWorkPage.tsx:5`](../src/components/tasks/TaskWorkPage.tsx#L5) | CV → KH | V | `src/components/annual-plans/AnnualPlanTaskList.tsx` | `AnnualPlanTaskList` |

<a id="pham-vi"></a>

## Phạm vi, giả định và cách rà

- Duyệt bằng cây cú pháp TypeScript trên 670 tệp JS/TS và biến thể trong danh sách Git, gồm tệp mới chưa bị bỏ qua. Có 485 tệp ứng dụng, 165 kiểm thử, 9 Prisma, 6 script, 1 triển khai và 4 cấu hình gốc. Đọc cả `prisma/schema.prisma` để xác định model. Số liệu theo cây làm việc tại thời điểm rà.
- Phân giải đường dẫn tương đối và `@/` theo tsconfig. Tính từng câu import, xuất lại, require, import kiểu và import động có đường dẫn trực tiếp. 2.882 tham chiếu nội bộ, trong đó 2.326 thuộc ứng dụng (2.059 V, 251 T, 16 D). 556 còn lại gồm 444 từ kiểm thử tới ứng dụng, 13 từ Prisma/script tới ứng dụng, 99 giữa các tệp phụ trợ. Kiểm thử gọi nhiều phân hệ là bình thường. Không có lỗi phân tích cú pháp hay đường dẫn nội bộ chưa phân giải trong tập này.
- Chia theo thư mục, tiền tố tên tệp và chức năng chính. Loại phụ thuộc cùng nhóm và đích Core khỏi danh mục 381 (352 V, 29 T). Core gồm xác thực, phiên, Prisma, tiện ích và UI chung. TH là trang tổng hợp, khung ứng dụng và điều hướng. TB là thông báo. Các tên tệp lịch sử có thể chưa phản ánh đúng trách nhiệm, ví dụ `office-editor` tính vào AI do chứa cả phiên chat, `task-navigation` tính vào Công việc dù phục vụ nhiều trang.
- NS Nhân sự, TK Tài khoản, PQ Phân quyền, CN Cá nhân, TS Tài sản, VT Vật tư, VTri Vị trí, 3D Bản đồ, CV Công việc, KH Kế hoạch năm, QT Quy trình, TL Tài liệu, HD Hợp đồng, KT Kế toán, AI Trợ lý.
- Đối chiếu 54 model ở 11 schema. Suy chủ dữ liệu theo schema, riêng `chung` phân cho NS, TK, VTri, TL và công ty dùng chung. `cong_viec` tách CV, KH và TB. Bỏ đích Core gồm công ty và nhật ký khi tính chéo. Bắt các lời gọi dạng `client.model.phương_thức(...)` trong `src`, gồm 619 đọc và 262 ghi trực tiếp. Đếm riêng SQL Raw. Số lệnh, số import và số cụm vòng là ba phép đo độc lập.
- Giới hạn của phân tích tĩnh gồm liên kết bằng chuỗi, worker, truy cập model qua biến, ghi lồng trong quan hệ, trigger, SQL migration, dịch vụ ngoài và đường đi lúc chạy. Chưa kiểm thử chức năng hay truy cập dữ liệu thật. Khi sửa từng nhóm cần rà lại nơi gọi, quyền và giao dịch trên mã mới nhất.

<a id="doi-chieu-13-16"></a>

## Đối chiếu nhóm 13–16 sau khi chuẩn hóa phần dùng chung

**18/12/2026 · Đã rà, chưa sửa ứng dụng.** Đối chiếu bằng cây cú pháp TypeScript và đường dẫn trong `tsconfig.json`. Cả 11 tham chiếu khớp tệp đích và tên đã thống kê. Lần theo các đường dẫn nội bộ qua 59 tệp trong `src`, kể cả kiểu dữ liệu và import động có đường dẫn xác định, không thấy đường quay lại tệp gọi qua 11 liên kết này. Vẫn có phụ thuộc hai chiều ở cấp phân hệ và xung đột lúc chạy.

| Ưu tiên đề xuất | Nhóm và số tham chiếu | Hệ quả người dùng có thể gặp |
| --- | --- | --- |
| 1 | [13 · Tài khoản và Nhân sự](#nhom-13) · 2 | Dữ liệu còn sót có thể khiến máy chủ cấp tài khoản ngoài ý định khi người thao tác đủ quyền. |
| 2 | [16 · Chat gọi nghiệp vụ](#nhom-16) · 4 | Chat có thể báo đang bận khi chính người dùng yêu cầu gợi ý kế hoạch năm. |
| 3 | [15 · Vị trí và Vật tư](#nhom-15) · 1 | Xem trước cho phép xóa nơi sử dụng phụ kiện nhưng khóa ngoại chặn khi xác nhận. |
| 4 | [14 · Điều hướng](#nhom-14) · 4 | Liên kết có hai đích có thể mở tài sản đầu tiên sau đăng nhập hoặc đổi mật khẩu. |

### 13 · Ý định tạo tài khoản

- [Quy tắc HR](../.agents/rules/HR-RULES.md#L26) yêu cầu chỉ tạo hồ sơ khi bỏ chọn. [Biểu mẫu](../src/components/employees/EmployeeManager.tsx#L1132) đã xóa các giá trị khi bỏ tích. Tuy nhiên, [kiểm tra đầu vào](../src/lib/validations/user.ts#L68) và [lệnh lưu](../src/actions/employee.ts#L131) vẫn xét cả tên đăng nhập, mật khẩu hoặc danh sách vai trò. Với `createAccount: false`, chỉ cần một trường còn giá trị hợp lệ là cả tạo và sửa có thể đi vào [nhánh cấp tài khoản](../src/lib/hr-mutations.ts#L107).
- Yêu cầu thiếu quyền quản lý tài khoản bị chặn. [Kiểm tra vai trò](../src/lib/rbac-server.ts#L97) vẫn giới hạn theo công ty và quyền người cấp. Chưa có bằng chứng đã phát sinh tài khoản ngoài ý muốn trong dữ liệu thật.
- **Đề xuất** · Từ chối dữ liệu mâu thuẫn trước giao dịch. Kiểm tra nơi gọi cũ bỏ trống cờ trước khi đổi cách xử lý. Tách [schema tài khoản](../src/lib/validations/user.ts#L104) về Tài khoản, công bố phần kiểm tra dùng cho cấp kèm. Hai schema hiện độc lập trong cùng tệp. Tài khoản giới hạn 100 phần tử vai trò trước khi loại trùng, HR nhận cả 101. Cần thống nhất giới hạn đầu vào, giữ cấp mặc định, kiểm tra quyền, giao dịch và nhật ký hiện có.

### 16 · Một lượt chat xin giữ lượt AI lần nữa

- [Chat giữ lượt](../src/actions/ai.ts#L134), [gọi mô hình](../src/actions/ai.ts#L454) rồi [chạy công cụ](../src/actions/ai.ts#L572). Khi `prepare_annual_suggestions` được chọn, [công cụ](../src/lib/ai-desk-server.ts#L236) gọi [gợi ý kế hoạch](../src/actions/annual-plan-ai.ts#L91) như một yêu cầu mới. [Lần giữ thứ hai](../src/actions/annual-plan-ai.ts#L108) gặp [khóa chống lặp](../src/lib/ai-model-call.ts#L40) vì [chat chưa kết thúc](../src/actions/ai.ts#L704). Lượt đầu có thể đã tốn phí. Lần gọi gợi ý bị chặn trước khi lấy kết nối `DRAFT`.
- **Đề xuất** · Để máy chủ điều phối bước gợi ý trong lượt chat đang chạy. Cấp số bước riêng theo [khóa duy nhất](../prisma/schema.prisma#L300), giữ hạn mức, thời gian, ghi nhận chi phí, quyền quản lý và phiên bản nháp. Giữ cơ chế xin lượt riêng khi dùng trực tiếp ở trang kế hoạch. Không mở tùy chọn bỏ kiểm tra khóa cho trình duyệt.
- **Giữ và ghi rõ phạm vi sử dụng** · [Xem trước xóa](../src/actions/location.ts#L271), [lịch sử vị trí](../src/actions/location.ts#L101), [lịch sử tài sản](../src/actions/asset.ts#L108) và [đọc kế hoạch](../src/actions/annual-plan.ts#L258) tiếp tục do phân hệ sở hữu kiểm tra phiên, công ty và quyền. Chat chỉ cần kết quả được phép xem. Ca [gọi công cụ trực tiếp](../tests/integration/ai-desk.test.cjs#L315) chưa bao phủ lúc chat giữ lượt. Cần thử toàn tuyến qua `askAi` với nhà cung cấp giả, gồm gọi lặp, thu hồi quyền và đối chiếu chi phí từng bước.

### 15 · Nơi sử dụng phụ kiện khác nơi xuất kho

- Ví dụ xuất phụ kiện từ kho A để dùng tại bàn B. [Lệnh cấp](../src/actions/inventory.ts#L167) ghi B vào `vi_tri_su_dung_id`. [Xem trước](../src/actions/location.ts#L279) và [xóa trong giao dịch](../src/lib/location-delete.ts#L45) chỉ tra vị trí nhập và xuất. Nếu B chỉ có liên kết này, kiểm tra hiện tại cho qua. [Khóa ngoại RESTRICT](../prisma/migrations/20261207090000_vi_tri_su_dung_phu_kien/migration.sql#L3) bảo vệ lịch sử khi xóa thật.
- **Đề xuất** · Vật tư cung cấp một phép kiểm tra cả ba liên kết theo công ty, dùng ở bước xem trước và kiểm tra lại trong giao dịch. Giữ riêng điều kiện tồn khi ngừng dùng. Thử cả trường hợp cấp phụ kiện sau khi đã xem trước và kiểm tra hoàn tác.
- [Vị trí](../src/actions/location.ts#L16) gọi [hàm nhận diện lỗi Vật tư](../src/lib/inventory.ts#L13) hai lần khi khớp. Hàm nhận cả chuỗi thử có tiền tố `Vật tư: `. Nên nhận diện đúng [lỗi còn tồn khi cập nhật](../prisma/migrations/20261117090000_vat_tu_va_phu_kien/migration.sql#L259) một lần và trả lời cố định. Giữ thông báo dự phòng cho lỗi khóa ngoại và lỗi lạ.

### 14 · Đích quay lại sau đăng nhập và lối vào 3D

- [Middleware](../src/middleware.ts#L9) lấy giá trị đầu tiên của `asset` hoặc `returnTo`. [Trang tài sản](../src/app/%28dashboard%29/assets/page.tsx#L14) và [hồ sơ](../src/app/%28dashboard%29/profile/page.tsx#L7) loại tham số lặp. Ví dụ `/assets?asset=1&asset=2` bị rút còn tài sản 1 khi chuyển hướng. [Kiểm tra quyền tài sản](../src/actions/asset.ts#L99) vẫn áp dụng.
- **Đề xuất** · Chỉ giữ đích nếu có đúng một giá trị hợp lệ. Giữ [quy tắc đường dẫn QR](../src/lib/asset-link.ts#L13) do Tài sản công bố, không nới sang URL bất kỳ. Kiểm tra thêm khi hết phiên và khi buộc đổi mật khẩu.
- [Nút HCNS](../src/components/locations/LocationManager.tsx#L195) là lối tắt được [thiết kế riêng](plans/LOCATION-MANAGEMENT-CHECKLIST.md#L88). Có thể dùng [đường dẫn sẵn có](../src/app/%28dashboard%29/office-3d/hcns/page.tsx#L6) để Vị trí không phụ thuộc hằng số nội bộ của 3D. Đánh đổi là thêm một lần chuyển hướng. Không tự đổi đích theo phòng đang chọn.

### Phạm vi kiểm chứng

Đạt 39/39 ca đơn vị trong tám bộ `asset-link`, `building-navigation`, `annual-plan-schedule`, `employee-manager-resolution`, `location-tree`, `username`, `work-location`, `role-permissions`. Các ca này kiểm tra chức năng liên quan. Bốn tình huống trên được thử riêng trong bộ nhớ với mã hiện tại.

| Phép thử cô lập | Kết quả quan sát |
| --- | --- |
| 13 · Giả lập lớp ghi hồ sơ, gửi cờ tắt với các trường trống rồi lần lượt để lại tên, mật khẩu hoặc vai trò | Trống thì chỉ lưu hồ sơ. Còn giá trị thì chuyển thông tin cấp tài khoản vào hàm ghi. Thiếu quyền hoặc đã nghỉ thì bị chặn. |
| 16 · Nhật ký giả, chạy hàm gợi ý khi tài khoản đang giữ lượt chat | Mã mới báo đang xử lý, mã cũ báo trùng. Sau `AI_DONE`, mã mới đến bước chọn kết nối `DRAFT`. Dừng trước khi gọi API. |
| 15 · Lần lượt giả lập một liên kết nhập, xuất hoặc sử dụng | Nhập và xuất bị chặn ở cả hai bước. Với nơi sử dụng, bước xem trước thành công và bước xác nhận chạm lệnh xóa giả. Hiệu lực khóa ngoại được đối chiếu trên SQL. |
| 14 · Giả lập thiếu phiên hoặc buộc đổi mật khẩu | Tham số `asset` lặp giữ giá trị đầu. Khi thiếu phiên tại hồ sơ, `returnTo` lặp cũng giữ giá trị đầu. Một mã hợp lệ vẫn được giữ đúng. |

Chưa chạy tích hợp PostgreSQL, trình duyệt hoặc toàn tuyến chat trong đợt này. Chưa rà nhóm 17–20 và các luồng AI ghi nghiệp vụ.
