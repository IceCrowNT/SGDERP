# Tài khoản mặc định và không gian cá nhân

- [x] Đã đối chiếu dữ liệu dùng chung và dữ liệu riêng khi một nhân sự có hai tài khoản trên Bàn làm việc. [Bảng liên kết tính năng ERP](../LIEN-KET-TINH-NANG-TAI-KHOAN-NHAN-SU-PHONG-BAN.md)

- [x] Chat dashboard là khả năng nền của mọi tài khoản hợp lệ gồm DEFAULT; không cấp grant nghiệp vụ. Chi tiết và kiểm chứng tại [plan AI — 20/11](AI-ASSISTANT-CHECKLIST.md#mở-chatbot-cho-mọi-tài-khoản--20112026).

Cập nhật **30/12/2026**. [Đã kiểm tra hiện tượng tải lại trang trên máy phát triển](#kết-quả-kiểm-tra). Đối chiếu code/DB xác nhận profile, dashboard, đổi mật khẩu và avatar dùng các bảng sẵn có; cột cá nhân hóa và hai bảng chat mới do plan AI quản lý; cờ đổi mật khẩu đã có. Chính sách DEFAULT hiện hành ở mục thiết kế DB bên dưới. Số tài khoản và grant tại các mốc backup/reset bên dưới là lịch sử; hiện trạng tại [bảng đối chiếu](README.md#đối-chiếu-plan-với-code-và-db). Chi tiết tại [Thiết kế tài khoản và không gian cá nhân](../THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md).

Rule nghiệp vụ: [PROFILE-DASHBOARD-RULES](../../.agents/rules/PROFILE-DASHBOARD-RULES.md).

Mở rộng đã triển khai ngày 16/11/2026: chat trên dashboard và cá nhân hóa AI trong profile được quản lý tại [Plan trợ lý AI](AI-ASSISTANT-CHECKLIST.md). Profile có hộp cài đặt cá nhân hóa AI, dashboard lưu/mở lại hội thoại; plan AI sở hữu cột/bảng, quyền, lịch sử và nghiệm thu của phần mở rộng này.

Bàn làm việc có [ba tab cá nhân](#đến-lượt-tôi-trên-bàn-làm-việc), mở **Tổng hợp** mặc định. Người dùng nhận ra cùng một tác vụ qua màu chữ và nền nhãn ở bảng, xem trước và chú thích biểu đồ. Bấm nhãn trong biểu đồ để lọc danh sách. Quyền, hội thoại và tác vụ AI theo [plan Trợ lý AI](AI-ASSISTANT-CHECKLIST.md).

## Đồng bộ giao diện — 09/11/2026

- [x] Ngày 09/12/2026: Hồ sơ của tôi hiển thị Giới tính từ hồ sơ HR ở chế độ chỉ đọc; không mở quyền tự sửa. Phạm vi dữ liệu và kiểm chứng do [plan HR](HR-CHECKLIST.md#giới-tính-nhân-sự--09122026) quản lý.
- [x] Điều chỉnh ngày 20/11/2026: gỡ bản mẫu KPI khỏi Bàn làm việc cá nhân và chuyển sang tổng quan Nhân sự (`/hr#kpi`); giữ dashboard cá nhân cho AI/công việc. Giữ sửa đồng bộ URL tab qua `useSyncExternalStore` đã kiểm chứng. Phạm vi và kiểm chứng do [plan HR](HR-CHECKLIST.md#bản-mẫu-kpi-trên-dashboard--19112026) sở hữu; chưa triển khai nghiệp vụ hoặc quyền KPI.

- [x] Sau khi đăng nhập hoặc đổi mật khẩu bắt buộc, [kiểm tra đường dẫn QR](../../src/lib/qr-return-path.ts) cho hồ sơ tài sản và [bản thương thảo PC01](CONTRACT-MANAGEMENT-CHECKLIST.md#qr-thuong-thao). Chỉ nhận đúng mẫu nội bộ với các ID hợp lệ. Không thay quyền hoặc bỏ bước đổi mật khẩu. Kiểm chứng theo [plan tài sản](ASSET-MANAGEMENT-CHECKLIST.md#liên-kết-hồ-sơ-và-tem-qr--16112026).

- [x] Hiện tại trình duyệt cắt vuông và thu nhỏ ảnh đại diện trước khi gửi. Chrome đã kiểm chứng PNG 14,4 MB thành WebP 512 × 512, đọc theo quyền và xóa ảnh. Sáu E2E không gian cá nhân đạt trên DB thử riêng.
- [ ] **Tạm dừng triển khai nén ảnh ở backend (25/11/2026).** Người dùng chọn ảnh JPEG/PNG/WebP và gửi nguyên tệp. Máy chủ sẽ kiểm tra ảnh, xoay đúng chiều, cắt vuông và nén thành WebP tối đa 512 × 512 để lưu. Khi nghiệm thu, đối chiếu tệp máy chủ nhận với ảnh gốc và đo dung lượng tệp đã lưu.
- [ ] Hướng mở rộng sau Profile: dùng lại bước nén phía máy chủ cho ảnh nghiệm thu công việc, giữ toàn khung và đủ độ phân giải để đọc chi tiết.
- [x] Profile có thẻ định danh, biểu tượng phòng/chức vụ, nhãn tài khoản và nhóm thông tin; các tab, trường sửa, đổi mật khẩu và upload giữ nguyên hành vi.
- [x] Nhóm không gian cá nhân 5/5 E2E đạt; kiểm tra Chrome desktop/mobile, không tràn ngang. TypeScript/lint đạt; giữ hành vi cập nhật liên hệ, avatar và mật khẩu.

## Phạm vi

- Dashboard và profile là quyền cá nhân của mọi tài khoản. Quyền nghiệp vụ của DEFAULT do quản trị chọn tại /roles.
- Tạo tài khoản tùy chọn khi thêm người, tự sinh `namdh`, `namdh1`…; không bắt chọn role ngay. Chọn sẵn cho người tạo đủ quyền, vẫn bỏ chọn được.
- Profile sửa liên hệ/ảnh; dữ liệu cơ cấu, mã nhân sự và quyền chỉ xem. Dashboard lấy việc và yêu cầu thực tế của người đăng nhập.
- Giữ 0..N tài khoản/người, dữ liệu và quyền cũ. Không tạo tài khoản hàng loạt hoặc tự cấp workflow.

Đã sao lưu nhất quán DB cục bộ trước thay đổi: 73 nhân sự, 61 tài khoản; giữ dữ liệu người dùng vừa bổ sung. Migration `20261105120000_khong_gian_ca_nhan` đã thử toàn chuỗi trên DB tạm và áp dụng local; thêm cờ đổi mật khẩu/DEFAULT, không đổi tài khoản cũ. Đối chiếu sau kiểm thử: toàn bộ bản ghi cũ và grant cũ không đổi; dữ liệu kiểm thử đã dọn.

<a id="đến-lượt-tôi-trên-bàn-làm-việc"></a>
## Tổng hợp trên Bàn làm việc

- [x] **BLV-01** Ngày 25/12/2026 đã gộp Tổng quan, Hộp việc và Đến lượt tôi thành [Tổng hợp](../../src/components/layout/DeskInbox.tsx) theo [mẫu đã chọn](../../outputs/desk-combined-20261225/index.html). Chuyển cách nhóm theo [IBM Carbon](https://www.carbondesignsystem.com/building-blocks/core/components/content-switcher/guidelines) và xem trước theo [Jira](https://support.atlassian.com/jira-software-cloud/docs/preview-work-items-in-jira-search-and-the-list-view/). Có thể xem lại [bốn phương án](../../outputs/desk-unified-20261225/so-sanh.html) và [năm mẫu tham khảo](../../outputs/desk-five-systems-20261225/so-sanh.html).
- [x] Các thẻ chỉ số nằm ngay trên Hộp việc, biểu đồ tác vụ và lịch hạn việc. Đã bỏ hàng Truy cập nhanh. Bảng hiển thị 10 dòng mỗi trang. Nhấn vào một dòng để xem trước bên phải hoặc trong hộp thoại trên màn hình hẹp. Hợp đồng dùng [hàm đọc riêng](../../src/actions/contract-preview.ts) gọi lại chi tiết có kiểm tra quyền để hiển thị người lập, phòng và tệp kèm theo. Quyết định nghiệp vụ thực hiện tại hồ sơ gốc.
- [x] **BLV-02** [Hàm đọc theo phiên](../../src/actions/personal-desk.ts) chỉ chạy khi cần. [Hộp việc](../../src/lib/dashboard-inbox.ts) và [Kế hoạch năm](../../src/actions/annual-plan.ts) giữ phạm vi quyền. Ba chỉ số đầu, biểu đồ và lịch dùng toàn bộ việc cần xử lý. Lọc, gom nhóm và xếp thứ tự trước khi phân trang. [Icon nguồn](../../src/components/layout/NavigationIcon.tsx) dùng chung với menu. Giữ chuông ở header và danh sách việc AI đã lưu bên dưới.

| Tab | Đường dẫn | Thao tác chính |
| --- | --- | --- |
| Tổng hợp | `/` hoặc `/?desk=work` | Mở mặc định ở Cần tôi xử lý, đổi góc nhìn bằng `view` và trang bằng `page`. Nhận lại đường dẫn cũ `overview` và `inbox` kèm `inboxView` |
| Trợ lý AI | `/?desk=ai` | Tiếp tục hội thoại và xử lý tệp |
| Lịch cá nhân | `/?desk=calendar` | Chọn ngày, xem bảy ngày tới và nhóm việc chưa có hạn |

- [x] **BLV-03** Đã bỏ tab Hỏi nhanh. [Điều hướng](../../src/lib/return-navigation.ts) giữ liên kết cũ `/?desk=quick` và liên kết hội thoại cho tài khoản được dùng Trợ lý AI. Tải lịch sử chat ngầm giữ nguyên trang chủ.
- [x] TypeScript, ESLint trong phạm vi mã ứng dụng đã sửa và 32 kiểm thử đơn vị liên quan đạt. Hai [ca Chrome với PostgreSQL riêng](../../tests/e2e/personal-workspace.spec.ts) đạt với 205 nháp, quyền khác nhau trên cùng nhân sự, đường dẫn cũ, tìm kiếm, nhóm, xem trước, điều phối và quay về từ kế hoạch, phiếu giao việc, quy trình. Đã xem [giao diện máy tính](../../outputs/desk-check/desk1440.png) và [điện thoại](../../outputs/desk-check/open390.png) với dữ liệu giả lập trên Chrome sáng/tối từ 320–1440 px. Chưa thử mở tệp của hợp đồng thật ở khung xem trước.
- [ ] Cá nhân hóa tab mở đầu theo tài khoản ở giai đoạn sau. Hiện chỉ ghi tab trong URL. Đề xuất để sau việc AI tự tổng hợp toàn bộ nguồn, nhất là khi chưa có công cụ đọc Hợp đồng trong chat.
- [x] Chuông dùng [thiết lập âm báo chung theo tài khoản](NOTIFICATION-MANAGEMENT-CHECKLIST.md#nghiep-vu) trên các trang ERP.

- [x] [Hợp đồng PC01](CONTRACT-MANAGEMENT-CHECKLIST.md#tiến-độ-và-kiểm-chứng) dùng chuông và **Cần tôi xử lý** theo lượt hiện hành. Hai cấp quản lý và hai cấp Kế toán có thêm **Chờ tôi duyệt**. Pháp chế nhận chung hoặc đích danh. Khi giao lại, thu hồi hoặc kết luận, chuông chuyển đúng người nhận. Người lập nhận khi trả bổ sung và khi có bản chốt mức 1 để thương thảo.

- [x] **Chờ tôi duyệt** hiển thị số hồ sơ Quy trình và ĐNTT đến đúng lượt. Từ dòng ĐNTT có thể mở phiếu và trở về bộ lọc sau khi duyệt hoặc trả bổ sung. Phiếu cần bổ sung hiện ở **Cần tôi xử lý** của người lập. Đã kiểm tra quyền theo bốn cấp duyệt trên PostgreSQL riêng và thao tác mở, trả phiếu, quay lại hàng chờ trên Chrome. [Điều kiện hàng đợi](../../src/lib/dashboard-inbox.ts) · [Kiểm thử ĐNTT](../../tests/integration/payment-request.test.cjs)
- [x] Góc nhìn **Cần tôi xử lý** gom ticket, bước quy trình và việc kế hoạch được giao cho người có quyền cập nhật. Việc kế hoạch mở đúng hạng mục và giữ đường về bộ lọc, trang của Bàn làm việc. Giữ riêng bản nháp và hàng đợi điều phối theo quyền. Có thể mở chi tiết từng dòng và tạo yêu cầu hỗ trợ ngay tại đây. [Thiết kế các góc nhìn](../THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md#5-dashboard-là-bàn-làm-việc-của-chính-người-dùng)
- [x] Đọc bảng công việc, hồ sơ, bước xử lý, nhân sự và phòng ban hiện có. Ưu tiên các việc quá hạn hoặc đến hạn trong 72 giờ theo thứ tự hạn, sau đó theo lần cập nhật gần nhất trong nhóm ticket/hồ sơ. Việc kế hoạch đến hạn trong 72 giờ được xếp chung với các nguồn khác. Mỗi trang tối đa 10 mục. Thao tác xem và lọc chỉ đọc dữ liệu.
- [x] Kiểm thử trên Chrome với PostgreSQL riêng: cùng tài khoản có việc nghiệm thu quá hạn, hồ sơ đến lượt duyệt và hồ sơ đã gửi chờ người khác. Luồng Chrome ngày 08/12 trên dữ liệu thử riêng mở cả ticket, việc kế hoạch và hồ sơ quy trình từ Hộp việc. Nút về từ hạng mục kế hoạch mở đúng tab, từ hồ sơ đang theo dõi giữ đúng bộ lọc. Đã kiểm tra phạm vi điều phối, tài khoản cùng nhân sự có quyền khác, phân trang 205 hồ sơ và hiển thị ở chiều rộng 390 px.
- [x] Trong chat, **Việc cần xử lý** có bốn nguồn độc lập gồm ticket, bước quy trình, việc kế hoạch và ĐNTT cần duyệt hoặc phải bổ sung. Mỗi nguồn có số lượng, trang tiếp theo và đường dẫn đúng hồ sơ. Lọc hôm nay, tuần này hoặc quá hạn theo giờ Việt Nam. ĐNTT dùng hạn thanh toán. Khi một nguồn tải lỗi hoặc chưa có trường hạn, thẻ ghi rõ lý do. [Công cụ đọc](../../src/lib/ai-desk-inbox.ts) · [Kiểm thử](../../tests/integration/ai-desk.test.cjs)

- [x] **BLV-04** [Bàn làm việc](../../src/components/layout/DashboardWorkspace.tsx) mở Tổng hợp mặc định. Thanh công cụ giữ ngày và tải lại. Xem bản nháp bằng Bộ lọc.
- [x] **BLV-04** [Hộp việc](../../src/components/layout/DeskInbox.tsx) giữ một nút Tất cả kèm tổng, bỏ tab trùng. Mặc định Việc cần làm. [Tất cả](../../src/components/layout/PersonalDashboard.tsx) tải thêm các nhóm có dữ liệu khi mở, [gộp theo nguồn và ID](../../src/components/layout/personal-desk.ts) trước khi phân trang. Việc đã tham gia theo dõi hồ sơ còn mở sau khi xử lý. Việc đã kết thúc gồm cả hủy, từ chối kết thúc, dừng và kết quả cũ. Nháp quy trình, ĐNTT, hợp đồng và hàng đợi điều phối nằm riêng trong Bộ lọc.
- [x] **BLV-04** Dùng chung [ActionTag](../../src/components/layout/DeskList.tsx) trong bảng, xem trước và chú thích. [Mỗi tác vụ](../../src/components/layout/personal-desk.ts) có màu biểu đồ và màu nhãn cùng tông theo [Sắc tươi](INFORMATION-ARCHITECTURE-CHECKLIST.md#1-xác-lập-nền-thiết-kế). Chrome với dữ liệu minh họa đã kiểm tra sáu lát tác vụ, bảy trạng thái, lọc và bỏ lọc ở 320, 390 và 1440 px. Xem [máy tính](../../outputs/qa-desk-02/desk.png) và [điện thoại](../../outputs/qa-desk-02/mobile.png).
- [x] **BLV-04** [Sáu thẻ](../../src/components/layout/DeskOverview.tsx) lọc theo [quy tắc cá nhân](../../.agents/rules/PROFILE-DASHBOARD-RULES.md). [Thanh tiến độ](../../src/components/ui/desk-progress.tsx) hiển thị trong danh sách và xem trước. [Hàm tính chung](../../src/lib/shared/step-progress.ts) nhận số bước hợp lệ từ [từng nguồn](../THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md#tien-do-hop-viec). [Quy trình](../../src/lib/workflow-progress.ts) dùng lại sơ đồ theo phiên bản trong một lần đọc. [Hợp đồng](../../src/lib/contract-desk-progress.ts) chỉ tính phiếu đúng đợt và bản. Không ghi thêm DB, cấu hình hoặc thông báo.
- [x] Đối chiếu chỉ đọc theo từng mã với một tài khoản trên VPS thử nghiệm. [Hàm đọc](../../src/lib/dashboard-inbox.ts) mới khớp 25/25 hồ sơ, thêm 7 việc đã tham gia và 6 kết quả so với 12 hồ sơ cũ. Hai quy trình vừa gửi vừa đến lượt được tính một lần. Hai phiếu điều phối đã có trong tổng và 2 nháp nằm riêng. Không thay đổi dữ liệu hay quyền.
- [x] TypeScript, ESLint, 77 kiểm thử đơn vị gồm [đếm trùng và lịch sử tham gia](../../tests/unit/personal-desk.test.ts) cùng [tiến độ trả lại và nhánh song song](../../tests/unit/desk-progress.test.ts) đều đạt. [Hai ca Chrome với PostgreSQL riêng](../../tests/e2e/personal-workspace.spec.ts) đạt, gồm 205 nháp, cách ly quyền, mở chi tiết và trở về, lọc việc đã tham gia, hủy quá 30 ngày, từ chối, điều phối và màn hình 390 px.
- [ ] Kiểm tra lại giao diện trên VPS sau khi phát hành.
- [ ] Xem xét trọng số khi có quy định nghiệp vụ. AI có thể tóm tắt lý do cần bổ sung từ lịch sử mà người lập được phép đọc nếu sau này có nhu cầu. Tỷ lệ vẫn tính bằng quy tắc.

### Tổng quan điều hành · Đang chọn mẫu

**A. Đặc tả yêu cầu**

- [x] **BLV-05** [Bản tham khảo tương tác cục bộ](../../outputs/desk-leadership-20261226/index.html) có bốn cách xem cùng một kỳ của Tập đoàn Sao Đỏ và một trang [Phòng KHĐT](../../outputs/desk-leadership-20261226/phong-ban.png). Số liệu và nhân sự đều là ví dụ. Ưu tiên chọn mẫu cấp tập đoàn trước.

| Mẫu | Thao tác tham khảo |
| --- | --- |
| [A · Điều hành](../../outputs/desk-leadership-20261226/A.png) | So kế hoạch với thực tế, chọn phòng hoặc việc trễ theo cách tổ chức thẻ của [SAP Fiori](https://www.sap.com/design-system/fiori-design-web/v1-136/page-types/floorplans/overview-page-ovp/overview-page-card). |
| [B · So sánh phòng](../../outputs/desk-leadership-20261226/B.png) | Chọn phòng để xem các việc cần hỗ trợ trong cùng kỳ, tham khảo [Power BI](https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-drillthrough). |
| [C · Quá hạn](../../outputs/desk-leadership-20261226/C.png) | Chọn ô theo phòng và số ngày trễ để lọc danh sách theo [Tableau](https://help.tableau.com/current/pro/desktop/en-gb/actions_filter.htm). |
| [D · Trọng điểm](../../outputs/desk-leadership-20261226/D.png) | Xem mốc bàn giao và đầu mối của các chương trình theo [Asana](https://help.asana.com/s/article/portfolio-management). |

- [ ] **BLV-06** Hai quyền độc lập dự kiến. **Xem tổng quan công ty** mở số liệu cấp công ty và cho chọn phòng để xem sâu. **Xem tổng quan phòng ban** mở tab mang tên phòng của nhân sự đăng nhập. Khi có cả hai quyền, chọn phòng ở cấp công ty giữ nguyên tab phòng mình.

**B. Thiết kế kỹ thuật**

- [x] **BLV-05** [Bản HTML nền sáng](../../outputs/bang-mau-sao-do-v3/index.html) so sánh ba cách phối màu trên Hộp việc và bốn mẫu A–D. Đỏ Sao Đỏ `#DA241B` cho Tạo mới, navy `#00358A` cho Xử lý, Lưu và Gửi duyệt. Các thao tác còn lại dùng nút viền, riêng xác nhận hủy hồ sơ dùng nền đỏ đậm. Biểu đồ dùng màu theo nhóm và thang sắc độ cho số ngày trễ theo [tham khảo Carbon](https://www.carbondesignsystem.com/building-blocks/data-visualization/color-palettes/). Đã thử ngoại tuyến trên Chrome cả khi trình duyệt ưu tiên nền tối. Đã chọn bộ 02 cho theme ERP. Bốn màn hình A–D vẫn là mẫu tham khảo.
- [x] **BLV-05** Đã thử trên Chrome với dữ liệu giả lập, từ tập đoàn chọn phòng, mở chi tiết việc, lọc việc trễ trên 7 ngày. Việc quá hạn thuộc số việc đang mở. Chưa kết nối dữ liệu thật, thay đổi DB, cấp quyền hay phát sinh thông báo.
- [ ] **BLV-06** Khi triển khai, kiểm tra quyền và phạm vi ở máy chủ theo [quy tắc vai trò](../../.agents/rules/ROLE-MANAGEMENT-RULES.md). Lấy công ty và phòng từ phiên đã xác thực. Thử đủ bốn tổ hợp quyền, trường hợp thiếu phòng, truy cập trực tiếp và thay đổi phòng. Chi tiết và thao tác giữ quyền phân hệ gốc. Cần chốt các công ty thành viên được tổng hợp nếu vượt phạm vi một công ty.
- [ ] Sau khi có nguồn đọc được phân quyền, cân nhắc cho Trợ lý AI tóm tắt các điểm chậm từ số liệu người xem được phép đọc. Số lượng và thời hạn do hệ thống tính.

## Duy trì đăng nhập trên trình duyệt

- [x] Đăng nhập và tự đổi mật khẩu cấp cookie HttpOnly và JWT cùng hạn 400 ngày. Mỗi ngày khi ERP đang hiển thị, hệ thống có thể gia hạn sau khi xác minh chữ ký, trạng thái tài khoản, công ty và phiên bản đăng nhập trong DB. Tab nền tiếp tục kiểm tra khi mở lại. Phiên 7 ngày còn hiệu lực được chuyển ở lần mở ERP kế tiếp.
- [x] Dùng lại cơ chế thu hồi theo tài khoản. Trình duyệt có thể xóa cookie sớm hơn, khi đó cần đăng nhập lại. Chrome giới hạn 400 ngày tính từ lần ghi cookie gần nhất. [Giới hạn cookie của Chrome](https://developer.chrome.com/blog/cookie-max-age-expires)
- Đối chiếu nghiệp vụ với Microsoft Entra. Quản trị viên có thể cấu hình riêng việc duy trì đăng nhập sau khi đóng trình duyệt và tần suất yêu cầu xác thực lại. Sao Đỏ chọn duy trì mặc định cho ERP, người dùng máy chung cần đăng xuất khi bàn giao. [Microsoft Entra – quản lý thời hạn phiên](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-session-lifetime)

- [x] Kiểm thử Chrome với PostgreSQL riêng. Đăng nhập thật rồi đóng và mở lại Chrome bằng cùng hồ sơ trình duyệt vẫn vào được ERP. Cookie cũ còn hạn và cookie dài hạn đã dùng 365 ngày (mô phỏng thời điểm cấp) tự gia hạn. Phiên hết hạn, bị thu hồi và tài khoản bị khóa đều về trang đăng nhập. Kiểm thử action quản trị xác nhận sửa tên/gán role giữ phiên, còn reset mật khẩu/khóa tài khoản thu hồi phiên.

## Cấp tài khoản và xem mật khẩu — 16/11/2026

### A. Đặc tả yêu cầu

**Chốt lại ngày 20/11/2026, thay chính sách cấp mới ngày 16/11:** mật khẩu được cấp lần đầu hoặc do admin đặt lại là mật khẩu tạm. Người dùng phải đổi thành mật khẩu riêng trước khi dùng hệ thống. Áp dụng cả tạo kèm hồ sơ và tạo tại `/accounts`, dù admin nhập tay hay hệ thống tự sinh; tài khoản quản trị do seed tạo mới cũng áp dụng.

| Tình huống | Hành vi cần đạt |
| --- | --- |
| Đăng nhập bằng mật khẩu mới được cấp/reset | Chuyển đến đổi mật khẩu; chưa truy cập nghiệp vụ hoặc sửa thông tin khác |
| Mật khẩu hiện tại sai, nhập lại không khớp hoặc chưa đủ độ dài | Báo lỗi, giữ yêu cầu đổi; không đổi mật khẩu hoặc phiên |
| Dùng lại chính mật khẩu tạm làm mật khẩu mới | Cho phép; vẫn cần nhập đúng mật khẩu hiện tại và xác nhận khớp, lưu thành công mới bỏ yêu cầu đổi |
| Đổi thành công | Cho vào hệ thống, phiên cũ hết hiệu lực; các lần đăng nhập tiếp theo không bị ép đổi lại |
| Admin chỉ sửa tên, trạng thái hoặc quyền, không nhập mật khẩu | Giữ nguyên cờ bắt buộc đổi, không tự cấp mật khẩu mới |
| Người quản lý tài khoản đổi tên đăng nhập tại `/accounts` | Tên mới duy nhất có hiệu lực ngay cho lần đăng nhập tiếp theo. Phiên hiện tại tiếp tục theo ID. Quản trị viên bàn giao tên mới cho người dùng. |

Nút con mắt ở hai form cấp tài khoản vẫn dùng được. Theo điều chỉnh tiếp theo ngày 20/11, cho phép giữ nguyên mật khẩu tạm khi hoàn tất form; bỏ đề xuất thao tác nghi lộ. Quên mật khẩu qua OTP email/Zalo đang được xem xét, chưa triển khai kết nối hoặc luồng khôi phục. Giữ trạng thái tài khoản hiện có; không reset hàng loạt hoặc chạy seed trên dữ liệu vận hành.

**Phương án quên mật khẩu đang xem xét, chưa duyệt triển khai:** ưu tiên OTP email, Zalo là kênh bổ sung. Nhập tên đăng nhập → gửi mã tới kênh khôi phục đã xác minh của tài khoản → xác minh OTP → tự đặt mật khẩu → đăng nhập lại; không buộc đổi lần nữa vì người dùng đã tự đặt. Không cho nhập một địa chỉ/số mới tại màn hình quên mật khẩu để nhận mã. Cần chốt nguồn email/số điện thoại, bước xác minh quyền sở hữu và nhà cung cấp gửi trước khi thiết kế DB/kết nối. Hiện chưa có tích hợp gửi OTP trong mã ứng dụng.

### B. Thiết kế kỹ thuật

- [x] Đổi tên đăng nhập trên bản ghi tài khoản hiện có. Ghi tên cũ và mới vào audit, kiểm tra tên ban đầu để phát hiện biểu mẫu đã cũ. Seed chỉ khởi tạo tài khoản khi công ty chưa có tài khoản. Đã kiểm tra trên PostgreSQL riêng với tên trống, tên trùng, quyền quản trị, phiên đang mở, đăng nhập bằng cả hai tên và chạy lại seed. Trên Chrome đã đổi tên qua form, kiểm tra báo trùng ngay dưới ô và tên mới trong danh sách sau khi lưu. Cách dùng ID ổn định cho các liên kết cũng là khuyến nghị của [Google Workspace Directory](https://developers.google.com/workspace/admin/directory/v1/guides/manage-users#update_a_user_account).
- [x] Chuông ĐNTT mở đúng phiếu theo quyền xử lý. Quyền xem toàn bộ không thêm phiếu vào chuông hay Bàn làm việc cá nhân. [Hồ sơ đề nghị kế toán](ACCOUNTING-REQUESTS-CHECKLIST.md#tiếp-nhận-đntt-đang-áp-dụng)


Dùng cột và cơ chế phiên hiện có theo [Thiết kế DB cần giữ](#thiết-kế-db-cần-giữ); không cần migration hay thay ba rule kỹ thuật chung. `saveAccount`/`saveEmployee` đặt cờ `true` khi cấp mật khẩu; seed chỉ đổi nhánh `create`. `changeMyPassword` kiểm tra mật khẩu trong transaction, tắt cờ khi lưu thành công, tăng phiên bản phiên và cấp lại cookie. Guard ở session, middleware, actor và profile giữ nguyên.

- [x] Bật yêu cầu đổi cho cả hai luồng cấp mới và seed tạo mới; reset vẫn bật yêu cầu và thu hồi phiên cũ. Màn hình bàn giao dùng cùng thông báo mật khẩu tạm.
- [x] Đồng bộ rule, thiết kế cá nhân và tham chiếu HR; giữ nút con mắt và trạng thái dữ liệu hiện có.
- [x] Đối chiếu trước sửa bằng transaction `READ ONLY`: 3/5 tài khoản local còn bật cờ, đều đang mở và tạo trước 16/11. Giữ nguyên các cờ này; không suy trạng thái lần đăng nhập đầu của tài khoản cũ từ ngày tạo.
- [x] E2E: mật khẩu tự sinh/nhập tay từ HR và Tài khoản đều yêu cầu đổi; reset buộc đổi lại và vô hiệu phiên cũ; đổi thành công mới mở nghiệp vụ và không ép lại ở lần đăng nhập kế tiếp.
- [x] Kiểm chứng lỗi mật khẩu hiện tại/nhập lại không làm mất cờ; giữ phiên/tài khoản khác cùng người và audit không chứa mật khẩu.
- [x] Hồi quy con mắt, bàn phím/mobile 390px (đã xem ảnh), profile/avatar, quyền và dashboard 205 hồ sơ. Cả 6 E2E trong `personal-workspace.spec.ts` đạt trên DB khôi phục riêng. Lượt đầu khi dev biên dịch có một lần chuyển về login thay vì profile; chạy riêng và chạy lại toàn bộ đều đạt, chưa tái hiện nguyên nhân, không sửa xác thực để né lỗi. Đã dọn DB thử; không ghi dữ liệu vận hành. Bằng chứng cục bộ tại `outputs/password-policy-20261120/`.
- [x] TypeScript, lint các file thay đổi và kiểm tra diff đạt; 45 liên kết/anchor trong tài liệu liên quan hợp lệ. Seed chỉ kiểm tra tĩnh, không chạy lại trên dữ liệu vận hành.

- [x] Điều chỉnh tiếp theo 20/11: bỏ kiểm tra mật khẩu mới phải khác mật khẩu hiện tại; giữ kiểm tra mật khẩu hiện tại/độ dài/xác nhận và thu hồi phiên sau lưu. Đồng bộ rule và thiết kế.
- [x] Kiểm thử lại trường hợp dùng chính mật khẩu tạm: bỏ cờ sau lưu, thu hồi phiên cũ và đăng nhập lại bình thường; hồi quy lỗi nhập sai/không khớp. Hai E2E mục tiêu đạt sau chạy lại, TypeScript/lint và 18 liên kết/anchor đạt. DB thử áp dụng migration có sẵn của công việc để khớp Prisma Client được thay đổi đồng thời; không áp dụng trên DB vận hành. Lỗi điều hướng về login ở lượt dev biên dịch đầu vẫn gặp, chạy lại đạt; chưa kết luận nguyên nhân hoặc sửa xác thực. Bằng chứng tại `outputs/password-reuse-20261120/`.

Định hướng kỹ thuật OTP (chưa triển khai): mã ngẫu nhiên, lưu an toàn, dùng một lần, hết hạn; giới hạn gửi lại và số lần nhập sai; phản hồi không tiết lộ tài khoản tồn tại; chỉ đổi mật khẩu sau xác minh thành công và thu hồi phiên cũ. Tham khảo [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). Kênh Zalo cần AppID/OA liên kết, ủy quyền và mẫu chứa mã xác thực đã duyệt; có phí gửi theo mẫu, theo [hướng dẫn chính thức Zalo](https://zalo.solutions/blog/cach-su-dung-va-ung-dung-cua-mau-tin-zns-xac-thuc-/g8yv8lcpvmj0c0wonqbpibgj). Chưa thay schema, cấu hình hoặc tích hợp nhà cung cấp.

## Thực hiện theo thứ tự

- [x] Tách nghiệp vụ khỏi rule Frontend/Backend chung sang `PROFILE-DASHBOARD-RULES.md`; đăng ký router, giữ quyết định DB trong plan. Chỉ sắp xếp tài liệu, không thay tính năng.

- [x] Đối chiếu code và DB 11/11: workflow có chức năng và đã có grant ở một số role, chưa có mẫu/hồ sơ vận hành; DEFAULT là nhóm tối thiểu; STAFF mẫu đã được loại theo [plan phân quyền](ROLE-MANAGEMENT-CHECKLIST.md#bộ-vai-trò-tối-thiểu).
- [x] Lưu thiết kế luồng, trường profile, quyền, dashboard và thay đổi DB dự kiến.
- [x] Workflow: quyền cấp tập trung tại `/roles`, đã bỏ bước tự cấp/xác nhận tại trang quy trình; người đủ quyền thấy giao diện mẫu/hồ sơ và nút tạo mẫu đầu tiên.
- [x] Tài khoản: nhóm DEFAULT, sinh tên chống trùng đồng thời, mật khẩu cấp một lần; không bắt role ở form cơ bản. Chính sách đăng nhập đầu theo quyết định 20/11 trong mục cấp tài khoản ở trên.
- [x] Profile: liên hệ, ảnh, đổi mật khẩu; API/action chỉ dùng danh tính trong phiên.
- [x] Dashboard: bỏ khối không phục vụ cá nhân, thêm việc chờ duyệt/thực hiện và hồ sơ theo quyền thực tế.
- [x] Trực quan hóa dashboard (09/11): thẻ số liệu có biểu tượng, danh sách dạng bảng trên desktop/thẻ trên mobile, nhãn trạng thái, biểu đồ thanh yêu cầu cá nhân bấm lọc được, lối tắt dạng ô và minh họa trạng thái trống. Dùng dữ liệu/phạm vi quyền hiện có, không thêm dependency hoặc đổi DB.
- [x] Kiểm thử và cập nhật kết quả vào checklist liên quan; chỉ đánh dấu hoàn thành sau triển khai.
- [x] Tách ràng buộc DB tài khoản/cá nhân khỏi rule DB tổng quát, giữ tại mục thiết kế DB bên dưới.

## Thiết kế DB cần giữ

- `tai_khoan.bat_buoc_doi_mat_khau` Boolean default false; action cấp tài khoản mới (kể cả mật khẩu tự nhập) và reset đặt true; seed đặt true chỉ khi tạo mới admin. Tự đổi thành công đặt false. Không đổi cờ của tài khoản cũ hàng loạt. Migration `20261105120000_khong_gian_ca_nhan` không đổi mật khẩu, phiên hoặc grant của tài khoản cũ; chính sách 20/11 dùng cột hiện có, không cần migration.
- DEFAULT được cấp [Tạo ĐNTT](ACCOUNTING-REQUESTS-CHECKLIST.md#tiếp-nhận-đntt-đang-áp-dụng) một lần khi khởi tạo hoặc chuyển đổi dữ liệu hiện có. Quản trị có thể lưu ma trận quyền cho vai trò này. Khi cấp tài khoản, hệ thống kiểm tra các quyền thực tế của vai trò tự chọn theo cùng điều kiện như khi chọn tay.
- [x] Đợt cấp ngày 01/12/2026 bổ sung 58 tài khoản có mật khẩu tạm cho nhân sự đang làm việc, gán Nhân viên và Nhân viên cơ bản. Đối chiếu sau cấp có 70/70 người đang làm việc có tài khoản mở.
- `ten_dang_nhap` unique toàn hệ thống. Cấp tên trong transaction theo thứ tự: hàng công ty → advisory phân quyền `(260126, companyId)` → advisory cấp tên toàn hệ thống `(260127, 0)`. Unique là ràng buộc cuối; không thay ID hoặc mã nhân sự để xử lý trùng tên.
- Profile dùng trường liên hệ/ảnh/địa chỉ sẵn có của `nhan_su`; dashboard đọc dữ liệu được phép xem, không tạo bảng profile/dashboard hoặc bản sao hồ sơ người. Quan hệ người–tài khoản và nghỉ việc theo [plan HR](HR-CHECKLIST.md#thiết-kế-db-cần-giữ).

## Hướng mở rộng cùng trình tạo quy trình

- [x] Bố cục dashboard được thay bằng Bàn làm việc ngày 17/11: Trợ lý AI và Việc của tôi; ưu tiên việc đến lượt trong khu workflow. Nút tạo yêu cầu và số việc nằm trong tab **Đến lượt tôi**. Chuông trên thanh chung nhận sự kiện theo quyền của tài khoản từ Công việc và Quy trình.
- [x] Chốt số “đang đến lượt tôi” lấy từ bước PENDING và quyền hiện tại, không lấy từ thông báo.
- [x] Đã đăng ký [quy tắc thông báo theo tài khoản cho mọi phân hệ](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) trong bảng định tuyến của dự án.
- [x] Dùng chung chuông, số chưa đọc và thao tác đánh dấu đã đọc theo tài khoản. Danh sách gộp theo từng việc hoặc hồ sơ. [Bốn bộ lọc của chuông](NOTIFICATION-MANAGEMENT-CHECKLIST.md#loc-chuong) tách trách nhiệm hiện tại theo mốc hạn và giữ riêng trạng thái đã đọc. Bấm thông báo mở thẳng hồ sơ có quyền xem. Ma trận sự kiện và người nhận ở [Công việc](TASK-MANAGEMENT-CHECKLIST.md) và [Quy trình](WORKFLOW-CHECKLIST.md).
- [x] Bấm thẻ thông báo ở góc màn hình để mở công việc hoặc hồ sơ và đánh dấu đã đọc. Dấu × đóng thẻ và giữ trạng thái chưa đọc. Nếu nhiều tin đến cùng lúc, bấm thẻ mở danh sách để chọn. Đã thử trên Chrome bằng cách bấm nội dung hồ sơ, bấm khoảng trống trên thẻ công việc, nhấn Enter và đóng bằng dấu ×.
- [x] Đã kiểm tra gửi lặp, chuyển giao, thu hồi quyền, nhiều tài khoản cùng nhân sự, đọc riêng từng nguồn và mở đúng hồ sơ trên chuông. Khi một tài khoản mất quyền cả phân hệ, chuông loại các mục thuộc phân hệ đó khỏi số chưa đọc. Bốn ca Chrome đạt trên bản build, gồm tự giao, hai tab, mở từ điện thoại, duyệt qua chuông và người lập nhận kết quả.
- [x] Đã sao lưu DB local, khôi phục trên DB thử rồi áp dụng migration. Đối chiếu toàn bộ trường của 14 thông báo Công việc trước và sau cập nhật trùng khớp. Prisma schema khớp DB local.

## Điều kiện nghiệm thu

- [x] Tạo hai người cùng kết quả chuẩn hóa tên, kể cả đồng thời, sinh tài khoản khác nhau; hồ sơ/tài khoản/role/audit lưu nguyên tử.
- [x] DEFAULT vào được dashboard/profile, không đọc HR/người khác hoặc tự cấp quyền qua request sửa tay; HR-only vẫn tạo người không kèm tài khoản.
- [x] Đổi mật khẩu/ảnh thành công; phiên cũ bị thu hồi, mật khẩu tài khoản khác không đổi; tài khoản hệ thống không cần hồ sơ giả.
- [x] Số việc cá nhân đúng với DB và danh sách chi tiết, kể cả trên 200 hồ sơ; thu hồi quyền/nghỉ việc chặn cả UI lẫn server.
- [x] Admin được cấp quyền điều phối dùng được màn hình Quy trình. Bàn làm việc đưa bước phê duyệt đến người được giao có đủ quyền xem và duyệt, kể cả hồ sơ do chính họ gửi.
- [x] Giao diện desktop/mobile, lỗi form có dấu `*` và cảnh báo; hồi quy HR, tài khoản, phân quyền, workflow đạt.

## Kết quả kiểm tra

- [x] Kiểm tra vòng lặp tải lại trên ERP local ngày 17–18/12. Khi lỗi tái diễn trên Bàn làm việc, Next.js ghi 55 sự kiện HMR trong một phút với danh sách module thay đổi trống. Di chuyển nhật ký không dừng vòng lặp ngay. Vòng lặp dừng trước khi đổi cấu hình nên chưa kết luận được tác nhân khởi phát.
- [x] [Tắt bộ nhớ đệm Turbopack trên đĩa riêng cho máy chủ phát triển](../ARCHITECTURE.md#nhat-ky-next-dev). Trên bản sao với tài khoản và DB thử riêng, giữ hai tab Chrome mở qua một lần khởi động lại. Bàn làm việc và Sổ hợp đồng mỗi tab tải lại đúng một lần, không lặp trong 23,5 giây theo dõi. Cả bốn lượt tải tài liệu đều trả HTTP 200, không có lỗi JavaScript. ESLint và TypeScript đạt cho `next.config.ts`.
- [x] Trên cổng 4000, Chrome thử kết nối lại trong lúc máy chủ khởi động hai lần do cảnh báo nâng cấp Next.js. Sau khi kết nối thành công, trang đăng nhập ổn định hơn 40 giây, kể cả khi Fast Refresh chạy. Nhật ký máy chủ ổn định chỉ ghi một lượt GET thành công cho `/contracts` trong phút đầu.
- [x] Hai lượt kiểm thử Chrome trên bản sao với DB và tài khoản thử riêng. Mở Bàn làm việc và Phòng ban tổng cộng tám lần, mỗi lần chỉ có một yêu cầu tải tài liệu, không có lỗi trang hoặc HTTP 500. Kiểm tra TypeScript, Prisma và ESLint cho phần thay đổi giai đoạn 1 đạt. Không đổi logic đăng nhập, quyền hay dữ liệu đang sử dụng.

Dashboard 17/11: đã chuyển sang Bàn làm việc với AI và Việc của tôi. Hồi quy 205 hồ sơ đạt: số đếm, phân trang và cách ly quyền giữa các tài khoản. TypeScript/lint/build đạt; 8 E2E workspace và kiểm tra UI chỉ đọc trên local, desktop/mobile 390px, được quản lý tại [plan AI](AI-ASSISTANT-CHECKLIST.md#đề-xuất-dashboard-là-không-gian-làm-việc-với-agent--17112026). Ảnh và kết quả tại `outputs/ai-dashboard/`; chưa nghiệm thu trên điện thoại thật hoặc API thật.

Ngày 09/11: đã xử lý lỗi đăng nhập do tiến trình `next dev` từ 06/11 giữ Prisma Client cũ, truy vấn `tai_khoan.dinh_danh` sau khi DB đổi sang `id`. Client trên đĩa và migration đã đúng; khởi động lại web giải quyết lỗi, không đổi mật khẩu/quyền hoặc dữ liệu vận hành. Ba E2E Chrome đạt: đăng nhập và chặn tài khoản khóa/phiên bị thu hồi; form tương tác trên `localhost` và `127.0.2.2`. Sau đổi schema và generate Prisma Client phải khởi động lại tiến trình web/Studio, không chỉ chờ HMR.

38 E2E (nhân sự/tài khoản, phân quyền, workflow, trường bắt buộc và không gian cá nhân) + 7 unit đạt. TypeScript, lint phần thay đổi, Prisma schema diff rỗng và `git diff --check` đạt. Đã xem desktop/mobile; avatar được kiểm tra file thật, quyền đọc và xóa. Dashboard thử 205 hồ sơ và phân trang. Build `npm run build -- --webpack` đạt sau chạy lại thông báo nâng cấp bảo mật Next.js. Còn cảnh báo có sẵn về phiên bản Next.js/middleware; chưa nâng framework.

Kiểm tra 06/11: E2E Chrome luồng cấp/gỡ quyền tại `/roles` đạt; tài khoản nhận quyền dùng workflow ngay, thu hồi quyền chặn truy cập, người thiếu quyền không có nút tự cấp. TypeScript, lint phần thay đổi và `git diff --check` đạt. Không sửa dữ liệu/quyền vận hành.

Kiểm tra sau migration quy ước tên 06/11: 51 E2E + 9 unit đạt trên tiến trình ứng dụng mới; dữ liệu tài khoản/profile và các grant trở về đúng baseline sau khi dọn fixture.

Sau khi tạo lại database demo cùng ngày: chỉ giữ tài khoản quản trị do seed tạo; tài khoản/profile demo khác cần tạo lại từ giao diện theo luồng hiện hành.

Bước vận hành còn lại: người quản lý rà quyền/role đang có tại `/roles`, sau đó mở `/workflows`; tạo mẫu nháp và chọn người thử nghiệm thực tế. Lần đối chiếu 11/11 chỉ đọc, không cấp quyền hoặc tạo mẫu.


### Điểm vào Công việc — 20/11/2026

- [x] Chat đọc chuông cá nhân, có lọc việc cần xử lý và liên kết mở hồ sơ. Truy cập lại lịch sử kiểm tra tài khoản nhận và quyền xem nguồn còn hiệu lực.
- [x] Tab **Tổng hợp** hiển thị số việc **Cần tôi xử lý**. Nút **Giao việc** nằm ở Lịch cá nhân và phân hệ Công việc theo quyền. Chuông công việc dùng chung nằm cạnh tài khoản đăng nhập. Từ chi tiết mở qua form hoặc thông báo, **Về Bàn làm việc** trở lại đúng tab.
- [x] Tạo yêu cầu theo nhân sự đăng nhập; hạn mặc định trống, lỗi giữ nội dung. Backend/DB và kết quả kiểm chứng tại [plan Công việc](TASK-MANAGEMENT-CHECKLIST.md); không thêm bảng dashboard.
- [ ] Cấp quyền pilot và dùng thử theo kế hoạch Công việc.
