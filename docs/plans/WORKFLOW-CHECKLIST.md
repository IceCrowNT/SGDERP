# Kế hoạch quy trình và duyệt công việc

Cập nhật **23/12/2026**. Phân hệ ở **0% nghiệm thu vận hành**. Quản trị hệ thống thiết kế và phát hành mẫu. Nhân viên dùng mẫu đã phát hành và xử lý bước được giao. [Danh mục mẫu](#danh-mục-mẫu-quy-trình) · [Trình thiết kế](#trình-thiết-kế-sơ-đồ-mẫu) · [Thiết kế quy trình](../THIET-KE-QUY-TRINH.md).

Vai trò các cấp, bảng thẩm quyền cần chốt và điểm bàn giao sang Công việc xem tại [plan tổng Công việc và Quy trình](TASK-WORKFLOW-COORDINATION-CHECKLIST.md).

## Luồng hồ sơ để đánh giá

Phân hệ [Hợp đồng PC01](CONTRACT-MANAGEMENT-CHECKLIST.md) tự xử lý các bước nghiệp vụ. Hai ca dưới đây dùng để kiểm tra khả năng duyệt và trả bổ sung của Quy trình chung.

**Demo MVP · kiểm tra hợp đồng.** Người lập gửi hồ sơ cho Pháp chế. Chạy hai ca để kiểm tra hai kết quả thẩm định.

- [ ] **Đạt ngay lần đầu.** Pháp chế duyệt → Kế toán nhận và xử lý → hồ sơ hoàn tất theo mẫu. Lịch sử ghi người thực hiện và kết quả từng bước.
- [ ] **Trả bổ sung rồi duyệt.** Pháp chế ghi lý do trả → hồ sơ về bước bổ sung của người lập theo đường nối trong mẫu → người lập sửa và trình lại → Pháp chế duyệt → Kế toán nhận và xử lý. Kiểm tra mã hồ sơ giữ nguyên, người lập thấy lý do và lịch sử phân biệt lượt trả với lượt duyệt sau khi sửa.

**Mẫu đặt taxi · đã triển khai kỹ thuật · 0% nghiệm thu vận hành.** Người tạo mẫu vẽ đường đi. Người mở hồ sơ phụ trách yêu cầu đặt xe và sửa nội dung khi hồ sơ được trả về.

```mermaid
flowchart TD
    S([Bắt đầu đặt xe]) --> A[Người mở hồ sơ hoàn thiện yêu cầu]
    A --> B{Trưởng phòng duyệt}
    B -->|Duyệt| C{Trưởng phòng HCNS duyệt}
    B -->|Trả bổ sung| A
    C -->|Trả bổ sung| A
    C -->|Duyệt| E([Ghi nhận được phép đặt xe])
```

| Tình huống | Ai xử lý | Kết quả trên hồ sơ |
| --- | --- | --- |
| Một trong hai cấp trả lại | Người lập hồ sơ bổ sung rồi gửi lại | Cùng mã hồ sơ. Mỗi lượt giữ người xử lý, thời điểm, đường đã chọn và nội dung bổ sung. |
| HCNS duyệt | Người lập hồ sơ sử dụng kết quả để đặt xe | Hoàn thành thủ tục xin phép. Có mã hồ sơ để tra cứu khi đối chiếu hóa đơn sau chuyến. |
| Thiếu người hoặc quyền khi đến một bước · xử lý sự cố sau demo | Người điều phối xem lý do và chuyển giao | Chỉ một bước đang mở. Người được giao phải đủ quyền tương ứng. |
| Mẫu khác có điểm kết thúc “Từ chối” | Người xử lý nhập lý do khi chọn đường tới điểm đó | Hồ sơ kết thúc với trạng thái bị từ chối. |
| Hủy hồ sơ trong bản thử hiện tại | Người lập hủy nháp của mình. Người có quyền điều phối hủy hồ sơ đang chạy. | Hồ sơ giữ lý do hủy và kết quả các bước đã xử lý. Người đang chờ xử lý nhận thông báo. |
| Người lập dừng hồ sơ theo chỉ đạo của lãnh đạo · đã chốt, để sau demo | Người lập hủy hồ sơ đang chạy của chính mình và ghi lý do. | Trên hạng mục năm đã liên kết, hồ sơ hiện **Đã hủy**. Có thể xem ai đã thực hiện phần nào. |

- [ ] Sau demo, nghiệm thu tình huống hủy hồ sơ kiểm tra hợp đồng. Người lập đã xuất và gửi hợp đồng, Pháp chế đã ghi kết quả thẩm định, Kế toán vừa nhận bước. Khi người lập hủy, Kế toán nhận thông báo dừng. Thống kê của hạng mục có một hồ sơ đã hủy, hai người đã đóng góp và không ghi lượt thực hiện cho Kế toán. Mở lại thống kê vẫn cho cùng kết quả. [Quy tắc hủy hồ sơ](../../.agents/rules/WORKFLOW-RULES.md#hủy-hồ-sơ-đang-xử-lý)

### Màn hình xử lý một hồ sơ

| Xử lý hồ sơ · cột trái | Tiến trình hồ sơ · cột phải |
| --- | --- |
| Bước đang chờ, người xử lý, nội dung được chuyển đến. Người được giao chọn hành động và xác nhận ngay tại đây. | **Sơ đồ quy trình** mở mặc định. Cùng các khối, mũi tên và vị trí như khi lập hồ sơ, thêm bước hiện tại, người đang xử lý và đường thực tế đã đi. Nhánh chưa dùng có nhãn **Chưa đến** hoặc **Ngoài nhánh hiện tại**. |
| Khi hồ sơ kết thúc, hiển thị kết quả của nhánh đã chọn, ghi chú thực tế và đầu ra đã khai báo. | Điểm kết thúc thực tế nổi bật. **Lịch sử từng lượt** cho biết ai đã xử lý, chọn đường nào và vì sao hồ sơ quay lại. |

Trên điện thoại, phần xử lý nằm trước tiến trình. Lịch sử chi tiết mở theo nhu cầu. Bước của mẫu tuần tự cũ chỉ được tính là đã qua khi có dữ liệu xử lý tương ứng.

- [x] Áp dụng [màu thao tác dùng chung](../../.agents/rules/FRONTEND-RULES.md#1-nhận-diện-và-thành-phần-dùng-chung) cho nhóm xử lý hồ sơ. Duyệt và hoàn tất dùng xanh lục trầm, gửi và chuyển giao dùng navy, từ chối và hủy dùng chữ đỏ gạch trước bước xác nhận. Tiến trình dùng navy cho bước đến lượt, hổ phách cho bước tạm dừng và xanh lục cho kết quả hoàn tất. Hủy hồ sơ chỉ dùng nền đỏ ở bước xác nhận. Nút xác nhận ghi đúng hành động đã chọn. Đã kiểm tra màn hình duyệt trên Chrome ở chế độ sáng và tối. Kiểm tra bảng màu dùng chung tại [plan giao diện](INFORMATION-ARCHITECTURE-CHECKLIST.md).
- [x] Đạt 18/18 ca trình duyệt Quy trình, nhánh song song và phiếu vật tư trên CSDL thử nghiệm. Đạt 15 ca đơn vị về sơ đồ, gồm tuyến duyệt của mẫu tuần tự đã chuyển đổi, kết thúc bị từ chối, bước hoàn tất và hai kết quả cùng hợp lệ. Trên sơ đồ đã lưu của hồ sơ taxi QT-00000630, cả hai bước duyệt có một nút Duyệt nền xanh và một nút Từ chối chữ đỏ. Hai bước thực hiện đều có Hoàn tất công việc nền xanh. Cạnh tùy chỉnh có kết quả chưa xác định dùng màu trung tính, kể cả khi được đánh dấu mặc định.

## Làm gọn hệ thống, giữ hướng phát triển Quy trình — 25/11/2026

Người phụ trách làm rõ vẫn muốn dùng Quy trình về sau; mục tiêu hiện tại là giảm phức tạp và tránh bản nháp chưa kiểm duyệt ảnh hưởng các phân hệ đang phát triển. Phương án xóa toàn bộ ở lượt trước chưa được duyệt và được đưa lại vào diện xem xét. Phần rà soát ngày 25/11 được lưu bên dưới. Quyết định ngày 01/12 về tách vật tư đã được thực hiện. Công việc/ticket SUPPORT_TASK độc lập.

- [x] Đối chiếu route/component/action, dashboard/AI, session/quyền, seed và tests: 12 file runtime riêng; phần dùng chung cần tách riêng tham chiếu WORKFLOW. Tài liệu riêng gồm plan này, `docs/THIET-KE-QUY-TRINH.md`, `.agents/rules/WORKFLOW-RULES.md`; cần phân biệt bản tham khảo chưa duyệt với tài liệu hướng dẫn hệ thống đang dùng.
- [x] Kiểm tra DB vận hành bằng transaction READ ONLY/RepeatableRead lúc 11:17 +07: 5 bảng lõi và `dong_vat_tu_quy_trinh` đều 0 hàng; `giao_dich_vat_tu.dong_vat_tu_id` không có giá trị khác null. Có 5 quyền WORKFLOW và 10 gán quyền cần gỡ riêng. Giữ 7 loại/9 mặt hàng/18 giao dịch vật tư, audit chung và 4 bảng Công việc. Catalog/count tại `outputs/workflow-removal-audit-20261125/snapshot.json`.
- [ ] Chốt phạm vi tạm ngừng: bỏ điểm vào/UI/truy vấn dashboard, ngăn cả truy cập trực tiếp và Server Actions; đưa mã nháp ra khỏi phần ứng dụng đang sử dụng/biên dịch, giữ bản sao đủ cả thay đổi chưa commit. Ngừng sử dụng/cấp mới quyền WORKFLOW trong hệ thống hiện hành.
- [x] Đã tách vật tư khỏi luồng xử lý hồ sơ. Xem [phạm vi và kiểm chứng](#tách-vật-tư-khỏi-quy-trình).
- [ ] Giữ plan/thiết kế dưới nhãn chưa duyệt, tạm ngừng; tổng quan hiện hành chỉ có trạng thái và nơi tra cứu. Chưa cần xóa bảng lõi rỗng hoặc viết lại migration cũ; xem xét schema sau khi duyệt yêu cầu Quy trình mới.
- [ ] Kiểm chứng Công việc, dashboard/AI, phân quyền, vật tư trực tiếp, build và bảo toàn dữ liệu. Chưa coi rà soát này là đã cô lập hoặc loại bỏ phân hệ. Mọi sửa ba rule chung vẫn theo [AGENTS.md](../../AGENTS.md#quy-trình-duyệt-ba-rule-kỹ-thuật-chung).

## Trạng thái chờ đánh giá plan — 20/11/2026

- [x] Ghi nhận yêu cầu chỉ đưa **Quy trình** về 0%; các phân hệ khác tiếp tục báo cáo tiến độ kỹ thuật theo thực tế. Checkbox kỹ thuật bên dưới là bằng chứng công việc trên bản nháp, không phải xác nhận nghiệm thu hoặc duyệt plan.
- [x] Kiểm tra DB local `sdg_erp` bằng transaction chỉ đọc: `mau_quy_trinh`, `buoc_mau_quy_trinh`, `ho_so_quy_trinh`, `buoc_xu_ly_quy_trinh`, `lich_su_quy_trinh` và `dong_vat_tu_quy_trinh` đều có 0 hàng; không có giao dịch vật tư liên kết. Không có bản ghi để xóa; giữ cấu trúc bảng, quyền và mã nguồn. Bằng chứng cục bộ: `outputs/workflow-status-review-20261120/db-check.json`.
- [ ] Người phụ trách đánh giá yêu cầu và thiết kế trong plan, xác nhận phạm vi trước khi tiếp tục triển khai/cấu hình pilot. Không tự phát hành mẫu hoặc coi việc giữ bản nháp là phê duyệt.

Rule nghiệp vụ: [WORKFLOW-RULES](../../.agents/rules/WORKFLOW-RULES.md).

## Ô chọn có tìm kiếm — 12/11/2026

- [x] Ô chọn mẫu và người xử lý/chuyển giao: đã chuyển sang tìm/chọn có hỗ trợ không dấu; kiểm thử giao diện và hồi quy đạt. Cách dùng chung và kiểm chứng tại [tổng quan](README.md#ô-chọn-dữ-liệu-có-tìm-kiếm--12112026). Không đổi dữ liệu hoặc quyền.

## Điều hướng và giao diện hồ sơ

- [x] Trang **Quy trình** có ba tab **Hồ sơ**, **Mẫu quy trình** và **Kho tài liệu**. Trong tab Hồ sơ, chọn **Hồ sơ tôi gửi**, **Chờ tôi xử lý** hoặc **Điều phối** theo quyền. Số hồ sơ khớp bộ lọc đang chọn trong tối đa 200 hồ sơ cập nhật gần nhất. Mở dòng số lượng để xem thống kê chung.
- [x] Chi tiết hồ sơ có đường về đúng nơi mở từ Bàn làm việc, chuông, danh sách hồ sơ, mẫu hoặc kho tài liệu. Danh sách giữ nhóm lọc, danh mục mẫu giữ từ khóa, trạng thái và phiên bản dùng để lập hồ sơ. Liên kết trực tiếp qua mã hồ sơ hoặc QR về trang Quy trình. [Kiểm thử điều hướng](../../tests/unit/task-navigation.test.ts)
- [x] Chrome trên DB kiểm thử riêng đã xác nhận quyền xem nhóm Điều phối, mở hồ sơ từ **Chờ tôi xử lý** rồi về đúng bộ lọc, và lập hồ sơ từ danh mục rồi quay lại đúng phiên bản phát hành cùng từ khóa tìm kiếm. [Luồng xử lý](../../tests/e2e/workflow-parallel.spec.ts) · [Danh mục mẫu và quyền điều phối](../../tests/e2e/workflow.spec.ts)
- [x] Bước mẫu dạng ô đánh số, chi tiết hồ sơ dạng timeline có nhãn trạng thái. Trạng thái trống và thiếu quyền có biểu tượng.
- [x] Nhóm workflow 10/10 E2E đạt; kiểm tra workspace và ảnh chi tiết quy trình trên desktop/mobile. TypeScript/lint đạt; giữ quyền, chuyển bước và lịch sử xử lý.

## Tách vật tư khỏi Quy trình

- [x] Từ 01/12/2026, nhân viên ghi nhận sử dụng trong phân hệ Vật tư. Hồ sơ quy trình mở, duyệt, hủy và hoàn tất theo quyền và dữ liệu quy trình. Đã gỡ bảng nhập, thao tác ghi trên máy chủ, truy vấn vật tư khi mở hồ sơ và lệnh xuất tự động khi kết thúc.
- [x] Giữ các dòng cũ, giao dịch đã ghi và sự kiện lịch sử để đối soát. Dòng dự kiến cũ chưa xuất được giữ nguyên khi hồ sơ hoàn tất. Kiểm tra chỉ đọc trong công ty của hồ sơ QT-00000630 trên local ngày 01/12 thấy 0 hồ sơ đang chạy còn dòng vật tư chưa xuất. [Plan Vật tư](INVENTORY-MANAGEMENT-CHECKLIST.md)
- [x] Đạt 32 ca tích hợp và một ca Chrome trên cơ sở dữ liệu thử riêng. Hồ sơ có dòng dự kiến 2 đơn vị, tồn 1, người xử lý thiếu quyền kho vẫn hoàn tất đúng một lần và số tồn vẫn là 1. Chrome xác nhận cả người có quyền kho cũng không thấy bảng vật tư. Đã kiểm tra TypeScript và ESLint phần sửa.

## Bản đầu

`/workflows`: tạo mẫu có phiên bản → phát hành → nhân sự gửi hồ sơ → duyệt/thực hiện theo phiên bản mẫu → kết quả và lịch sử. Luồng hỗ trợ IT được kiểm thử bằng công ty và tài khoản giả; chưa gán người hoặc quyền cho dữ liệu vận hành.

- [x] Tách nghiệp vụ khỏi rule Frontend/Backend chung sang `WORKFLOW-RULES.md`; đăng ký router, giữ quyết định DB trong plan. Chỉ sắp xếp tài liệu, không thay tính năng.

- [x] 5 bảng tiếng Việt, thêm vào 9 bảng lõi; migration chạy trên DB tạm trước khi áp dụng local sau backup. Không seed lại HR/tài khoản/quyền đang có.
- [x] Tách ràng buộc DB workflow khỏi rule tổng quát; tập trung tại mục thiết kế DB bên dưới, không đổi động cơ quy trình.
- [x] `/roles` chọn riêng VIEW, CREATE, APPROVE, EXECUTE, MANAGE; server kiểm tra quyền **và** quan hệ hồ sơ/người được giao.
- [x] Mẫu nháp, phát hành, ngừng dùng, sao chép phiên bản; mẫu đã phát hành bất biến, một bản phát hành cho mỗi mã/công ty.
- [x] Hồ sơ nháp, gửi, từ chối, lập lại thành hồ sơ mới; hộp việc, chi tiết, lịch sử. Chỉ lấy tối đa 200 hồ sơ được cập nhật gần nhất theo phạm vi quyền.
- [x] Chọn nhân sự cụ thể hoặc phụ trách phòng người gửi; thiếu người/quyền chặn gửi hoặc tạm dừng bước. Điều phối chuyển giao có lý do, không duyệt thay.
- [x] Chốt phòng lúc gửi và người xử lý lúc kích hoạt bước. Người gửi được duyệt hồ sơ khi được giao bước và tài khoản hiện tại có quyền xem, duyệt. Máy chủ kiểm tra lại phân công, quyền và trạng thái đang làm việc.
- [x] [Khôi phục bước duyệt bị chặn vì trùng người gửi](../../prisma/migrations/20261201163000_khoi_phuc_buoc_duyet_nguoi_gui/migration.sql). Đã thử trên bản sao PostgreSQL với cả trường hợp thiếu tài khoản và nhân sự ngừng làm việc. Trên local, hồ sơ 635 đã chuyển về chờ người được giao duyệt, giữ lịch sử tạm dừng và gửi một thông báo. Chạy lại trên bản sao giữ nguyên số sự kiện và thông báo.
- [x] Khóa công ty → khóa phân quyền → hàng hồ sơ; trạng thái, phân công và lịch sử cùng transaction. Trigger giữ mẫu/nội dung đã gửi/lịch sử, FK cùng công ty/cùng mẫu và một bước mở.
- [x] Chuẩn hóa khóa workflow sang `id`, `company_id` và các FK nghiệp vụ có hậu tố `_id`; cập nhật trigger bảo vệ mẫu/hồ sơ, thử đủ 15 migration trên DB tạm và giữ nguyên dữ liệu hiện có.
- [x] 10 E2E workflow + 20 E2E hồi quy phân quyền/HR/phòng ban + 6 unit đạt. TypeScript, lint phần thay đổi, schema diff rỗng và `git diff --check` đạt. Đã xem desktop/mobile.
- [x] Build Webpack đạt; build Turbopack gặp lỗi môi trường mở cổng tiến trình khi xử lý CSS. Không đổi framework/config/dependency để vượt lỗi.
- [x] Đối chiếu backup: 72 nhân sự, 60 tài khoản, 19 phòng ban, 7 role và các grant cũ không đổi. Chỉ thêm 5 quyền và 5 bảng rỗng; dữ liệu kiểm thử đã dọn.
- [ ] Người phụ trách chọn pilot thực tế, cấp quyền qua `/roles`, chọn head/người xử lý và nghiệm thu.
- [x] Sửa trải nghiệm khởi tạo theo [thiết kế không gian cá nhân](../THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md): quyền cấp tập trung tại `/roles`, mở giao diện và nút tạo mẫu khi đủ quyền. Đã bỏ bước xác nhận/tự cấp quyền tại workflow theo yêu cầu 06/11. Kiểm tra 05/11: chưa role vận hành nào có WORKFLOW, chưa có mẫu; đây là nguyên nhân admin chỉ thấy hướng dẫn sang `/roles`.

Kiểm tra bổ sung 05/11: bộ 38 E2E tích hợp và 7 unit đạt sau bổ sung onboarding và dashboard cá nhân. Không cấp thêm grant cho công ty thật khi kiểm thử.

Kiểm tra 06/11: E2E Chrome luồng cấp/gỡ quyền tại `/roles` đạt; tài khoản nhận quyền dùng workflow ngay, thu hồi quyền chặn truy cập, người thiếu quyền không có nút tự cấp. TypeScript, lint phần thay đổi và `git diff --check` đạt. Không sửa dữ liệu/quyền vận hành.

Kiểm tra sau đổi tên DB 06/11: toàn bộ 51 E2E và 9 unit đạt trên bản build mới; mẫu quy trình 1, bước mẫu 4, chưa có hồ sơ chạy, đúng bằng backup trước migration. Trigger bảo vệ không còn tham chiếu cột cũ.

Sau khi tạo lại database demo cùng ngày: 5 bảng workflow đã được tạo đúng schema và đang rỗng; mẫu/bước thử cũ không phục hồi. Tạo mẫu demo mới qua `/workflows` sau khi cấp quyền tại `/roles`.

## Quy trình trong chat

### A. Đặc tả yêu cầu

Người dùng có thể tìm mẫu đã phát hành, lập một hồ sơ theo mẫu và hỏi hồ sơ đang đến lượt ai. Quản trị hệ thống có quyền quản lý Quy trình có thể soạn sơ đồ mẫu, xem lại và lưu nháp ngay trong chat. Người có thẩm quyền xác nhận phát hành mẫu hoặc xác nhận thao tác trên hồ sơ. Quyền chi tiết tại [rule Quy trình](../../.agents/rules/WORKFLOW-RULES.md#làm-việc-với-quy-trình-trong-chat).

| Tình huống | Kết quả cần thấy |
| --- | --- |
| “Tạo mẫu đăng ký taxi, chuyển trưởng phòng duyệt” | Thẻ đề xuất hiển thị các bước và người phụ trách. Xác nhận lưu tạo mẫu nháp. Phát hành là thao tác riêng trên phiên bản đã lưu. |
| “Thêm bước trưởng phòng HCNS kiểm tra và duyệt” | Tra người phụ trách phòng từ cơ cấu công ty và kiểm tra quyền duyệt. Tiếp tục trên sơ đồ đang soạn. Nếu thiếu người phù hợp, trợ lý hỏi lại trong chat. |
| “Lập phiếu theo mẫu đăng ký taxi” | Tìm đúng mẫu phát hành. Xem nội dung, xác nhận lưu, chỉnh lại nháp của mình nếu cần, sau đó xác nhận gửi. |
| “Hồ sơ nào chờ tôi duyệt?” | Danh sách theo đúng người và quyền. Đề xuất quyết định ghi rõ hồ sơ, bước và đường đi. Tải lại hội thoại thấy kết quả xác nhận. |

### B. Thiết kế kỹ thuật

- Thiết kế DB dùng lại trường JSON của tin nhắn AI để giữ đề xuất và biên nhận. Các bảng mẫu, hồ sơ, bước, lịch sử và thông báo dùng chung với màn hình Quy trình.
- Công cụ đọc lấy đúng công ty và phạm vi hồ sơ của phiên. Công cụ chuẩn bị lưu đề xuất vào tin nhắn trả lời. Khi xác nhận, server nhận mã hội thoại và lượt chat, đọc đề xuất của chủ sở hữu và kiểm tra quyền, dữ liệu và phiên bản trong giao dịch.
- [x] Đăng ký 5 công cụ đọc và 4 công cụ chuẩn bị đề xuất. Chế độ Tra cứu chỉ có nhóm đọc. Kết quả chat giữ mã mẫu/hồ sơ, kiểm tra lại nguồn trước khi đọc lịch sử hoặc xác nhận.
- [x] Đạt 10/10 [ca tích hợp chat Quy trình](../../tests/integration/ai-workflow.test.cjs) trên PostgreSQL riêng với OpenAI giả lập, gồm trường hợp người gửi được giao duyệt và xác nhận quyết định trong chat. Khi AI sửa mẫu đã kéo tay, đổi tên giữ tọa độ các khối và thêm bước chỉ đặt khối mới. Đã đối chiếu bản xem trước với sơ đồ lưu sau xác nhận. Các ca còn lại gồm tìm người phụ trách có quyền, phân biệt Quy trình với ticket, thiết kế và phát hành, lập và xử lý hồ sơ, thông báo, xác nhận đồng thời, thu hồi quyền, dữ liệu khác công ty, chat lưu trữ, sơ đồ sai và hai bước song song. Các bộ hồi quy đã kiểm tra gồm 7/7 ca bộ xử lý Quy trình và 9/9 ca AI cho tài khoản mặc định.
- [x] Chrome máy tính đã hiển thị sơ đồ trước khi lưu. Xác nhận tạo đúng một mẫu nháp. Tải lại hội thoại và mở từ kết quả dẫn tới đúng mẫu.
- [x] Kiểm thử [lịch sử có cả Quy trình và phiếu hỗ trợ](../../tests/e2e/ai-support-task.spec.ts) trên Chrome. Thẻ Quy trình không hiện danh sách tiếp nhận hỗ trợ. Chọn người ở một lượt hỗ trợ cũ cho xem trước trong ô soạn. Lượt hỗ trợ mới nhất vẫn có thể lập nháp ngay.
- [x] Kiểm tra riêng thẻ đề xuất trên Chrome ở 390 × 844 với CSS của ứng dụng. Tiêu đề, nội dung và nút xác nhận vừa chiều ngang. Kiểm thử toàn luồng trên điện thoại còn chờ vì máy chủ thử nghiệm hết thời gian khi tải dashboard.
- [ ] Nghiệm thu bằng yêu cầu tiếng Việt qua kết nối OpenAI thực tế với các vai trò và mẫu do người phụ trách chọn.

## Phạm vi quyền

| Quyền | Có thể làm |
| --- | --- |
| VIEW | Xem mẫu phát hành; hồ sơ mình gửi, được giao hoặc đã xử lý |
| CREATE | Kèm VIEW: tạo/sửa/gửi/hủy nháp của mình |
| APPROVE | Cùng quyền xem, duyệt hoặc từ chối bước đang giao cho mình, kể cả khi mình là người gửi hồ sơ. |
| EXECUTE | Kèm VIEW: hoàn tất bước thực hiện đang giao cho mình |
| MANAGE | Gồm VIEW toàn công ty, chuyển giao và hủy hồ sơ đang chạy. Quản lý mẫu còn yêu cầu ACCOUNTS MANAGE và ROLES MANAGE; không bao gồm CREATE/APPROVE/EXECUTE |

`pham_vi=ALL` chỉ xác nhận grant workflow hợp lệ trong tenant; quyền VIEW vẫn có bộ lọc theo hồ sơ, không có nghĩa thấy tất cả. Chưa xây scope phòng ban tổng quát. Chức vụ và head không tự cấp quyền.

Ngày 01/12/2026, Sao Đỏ chốt dùng người được giao theo mẫu làm căn cứ phê duyệt. Nếu trưởng phòng gửi đề xuất và mẫu giao chính trưởng phòng duyệt, hồ sơ chờ người đó bấm duyệt hoặc từ chối. Dynamics 365 cũng cho phép người gửi xử lý bước được giao và có tùy chọn riêng khi tổ chức cần cấm. [Microsoft Learn về người gửi đồng thời là người duyệt](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/fin-ops/organization-administration/configure-approval-process-workflow#prevent-the-submitter-from-approving-steps-in-the-workflow)

Chưa gồm tệp đính kèm, biểu mẫu động, điều kiện, hạn mức tiền, ủy quyền hoặc nhắc việc/email trong động cơ tuần tự hiện tại. Vùng kéo thả hỗ trợ mô phỏng ở bước thiết kế. Không tạo hai nơi phê duyệt chính thức cho cùng hồ sơ với 1Office.

## Phân công khi chuyển bước

### A. Đặc tả yêu cầu

**Đã triển khai local, chưa nghiệm thu vận hành.** Dùng bước Thực hiện hoặc Phê duyệt với lựa chọn **Do bước trước chỉ định**. Số ô chọn tùy thuộc các bước thực sự sắp mở trên đường đã chọn. Giữ tên và nhân sự của từng bước riêng biệt.

```mermaid
flowchart TD
    A[Người tạo gửi đề xuất] --> B[Trưởng phòng duyệt]
    B -->|Một phòng| C[Chọn người cho một bước]
    B -->|Hai phòng| D{Tách song song}
    D --> E[Phòng thứ nhất]
    D --> F[Phòng thứ hai]
    E --> G{Chờ tất cả}
    F --> G
    G --> H[Tổng giám đốc ký QR]
    C --> H
```

| Tình huống | Kết quả mong đợi |
| --- | --- |
| Chọn luồng hai phòng | Trưởng phòng chọn người cho từng nhánh ngay khi duyệt. Mỗi người nhận thông báo và xử lý độc lập. |
| Một nhánh đã gắn sẵn người | Chỉ chọn người cho nhánh còn lại. Không nhập nhân sự cho đường không chọn. |
| Chọn thiếu hoặc người nhận đã đổi phòng, mất quyền | Giữ nguyên bước hiện tại, chưa ký, chưa giao và chưa báo tin cho bất kỳ nhánh nào của lần chuyển này. |
| Gửi hồ sơ, quay lại bước cũ hoặc qua điểm hợp | Người gửi, người xử lý lượt mới hoặc người hoàn tất nhánh cuối chọn đúng các bước đích cần giao. |

### B. Thiết kế kỹ thuật

- [x] **Thiết kế DB cần giữ.** [Migration](../../prisma/migrations/20261223143000_giao_nguoi_khi_chuyen_buoc/migration.sql) thêm `PREVIOUS_ACTOR` vào kiểu của `buoc_mau_quy_trinh.cach_chon_nguoi`. Giữ `nguoi_chi_dinh_id` trống. Mỗi bước dùng FK người nhận hiện có ở `buoc_xu_ly_quy_trinh`. Lịch sử giao lưu người thao tác, mã khối, người nhận và phòng của lượt này. Không thêm bảng hay sửa hồ sơ cũ.
- [x] Máy chủ giới hạn danh bạ theo quyền chuyển bước và loại bước đích. Trong giao dịch, kiểm tra lại người thực hiện, phiên bản và từng đích theo đường chạy thật. Chỉ chấp nhận đủ một lựa chọn cho mỗi khối cần giao. Lỗi hủy toàn giao dịch. Dùng lại sự kiện giao bước, quyền đọc, chuông và tệp hiện có. Tham khảo [Camunda – User tasks](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/) và [Parallel gateway](https://docs.camunda.io/docs/components/modeler/bpmn/parallel-gateways/). Người xử lý chọn theo phòng là quy ước Sao Đỏ.
- [x] Sao lưu local, khôi phục vào PostgreSQL riêng và thử migration trước khi áp dụng local. Prisma đối chiếu không chênh lệch. Giữ nguyên 14 mẫu, 82 bước mẫu và 9 hồ sơ. Đã tạo lại Prisma Client và khởi động lại web, Studio.
- [x] Đạt 44 kiểm thử đơn vị và 26 kiểm thử tích hợp trên PostgreSQL riêng, gồm kiểm tra quyền, phòng ban, nhánh gán sẵn, trả lại, giao sau điểm hợp, lịch sử, QR và thông báo. Chat hỗ trợ soạn mẫu và hướng dẫn mở hồ sơ nếu cần chọn người.
- [x] TypeScript toàn dự án, ESLint các tệp thay đổi và hai ca Chrome đạt. Đã kiểm tra bốn cách phân công, mẫu cũ, chọn nhánh, đổi phòng và giao hai nhánh trên màn hình rộng và điện thoại giả lập. Khi chạy đồng thời nhiều kiểm thử local, có lần truy vấn làm mới chuông báo hết thời gian. Việc tạo thông báo từng nhánh đã được kiểm tra ở DB riêng.
- [ ] AI có thể hỗ trợ tổng hợp ý kiến cho người ký sau khi thử luồng chính. Việc chỉ định nhân sự do người xử lý quyết định.

## Nhánh song song và chờ đủ nhánh — triển khai 30/11/2026

### A. Đặc tả yêu cầu

**Đã triển khai và kiểm chứng kỹ thuật trên local ngày 30/11; chưa triển khai VPS, chưa nghiệm thu vận hành.** B hoàn thành thì mở đồng thời C, D, E. Nhánh nào làm việc của nhánh đó; nhánh xong giữ kết quả và chờ. Chỉ khi cả ba hoàn thành và tới điểm hợp trong cùng lượt, hệ thống mới mở F — node được người thiết kế chỉ định bằng đường nối sau điểm hợp. F không phải tên/ID ghi cứng.

Trước đợt này hệ thống chọn một đường ra và có tối đa một bước PENDING/BLOCKED trên mỗi hồ sơ. Luồng cũ B chọn một trong C/D/E, rồi nhánh đó đi thẳng tới F tiếp tục dùng đường nối thường, không thêm node. **ANY song song và ngưỡng “đủ 2/3” nằm ngoài phạm vi hiện tại**; bỏ thiết kế node “Chỉ cần một” khỏi phần cần triển khai.

**Sơ đồ hành vi đã triển khai:**

```mermaid
flowchart TD
    A[A] --> B[B]
    B --> S{"+ Tách song song"}
    S --> C[C]
    S --> D[D]
    S --> E[E]
    C --> J{"+ Chờ tất cả"}
    D --> J
    E --> J
    J --> F[Node kế tiếp đã chỉ định]
```

| Tình huống | Hành vi |
| --- | --- |
| B hoàn thành | Mở C/D/E trong cùng lượt; mỗi nhánh có người/quyền và thông báo giao riêng. |
| C xong trước | Giữ kết quả C; D/E tiếp tục. Hiện “Đã xong 1/3 nhánh — đang chờ D, E”. Không mở F. |
| D xong tiếp | Giữ kết quả C/D; E tiếp tục. Hiện “Đã xong 2/3 nhánh — đang chờ E”. Không yêu cầu C/D làm lại. |
| E xong cuối | Điểm hợp đủ ba nhánh thì mở F đúng một lần, giao và thông báo cho người xử lý F. |
| Một nhánh thiếu người/quyền hoặc đang bổ sung | Chỉ nhánh đó cần xử lý vướng mắc; nhánh khác tiếp tục, nhánh đã xong giữ kết quả. F vẫn chờ. Không tự đóng cả nhóm hoặc quay lại B. |
| Hai nhánh cuối hoàn tất đồng thời/gửi lặp | Chỉ ghi nhận mỗi lần đến hợp hợp lệ một lần; F và thông báo giao F không bị nhân đôi. |

Dùng hình thoi dấu `+` cho cả **Tách song song** và **Chờ tất cả**, với nhãn vai trò luôn hiện. Điểm tách có một đầu vào/nhiều đầu ra, điểm hợp có nhiều đầu vào/một đầu ra. Nhãn, ký hiệu và số nhánh đã xong phải đọc được trên palette, canvas, mô phỏng, hồ sơ và bản xuất đơn sắc; không chỉ dựa vào màu. Khi chạy, hiển thị từng nhánh và người đang phụ trách thay cho một “bước hiện tại” duy nhất.

Đối chiếu [Camunda 8 — Parallel gateway](https://docs.camunda.io/docs/components/modeler/bpmn/parallel-gateways/): điểm tách mở tất cả đường ra để chạy độc lập, điểm hợp đợi từng đường vào. Đây là ngữ nghĩa chuẩn của loại gateway song song trong nguồn, không phải tùy chọn lấy kết quả đầu tiên. Sao Đỏ áp dụng hành vi này vào engine hiện có, chưa cần cài bộ máy BPMN bên ngoài hoặc tuyên bố tuân thủ toàn bộ BPMN. Lợi ích: đúng việc của từng người, giữ kết quả đã làm; đánh đổi: nhánh chưa xong sẽ giữ node sau ở trạng thái chưa được giao.

**Giới hạn triển khai:** nhóm tách/hợp có cặp, một tầng; mọi nhánh có đường hợp lệ tới điểm hợp và có thể gồm nhiều bước tuần tự. Luồng bổ sung phải ở trong nhánh, giữ định danh nhánh/lượt và không reset nhánh khác. Không cho đường đi tắt hoặc quay lại vượt ranh giới nhóm khi chưa có thiết kế tương ứng. Nhánh có kết quả từ chối không mặc nhiên được tính là hoàn thành tại điểm hợp; cách kết thúc từ chối/hủy toàn hồ sơ cần đặc tả riêng trước khi cho phát hành kiểu đường đó. Không tự áp dụng đề xuất cũ “một nhánh từ chối thì hủy mọi nhánh”. Giữ mẫu/hồ sơ tuần tự và vòng trả cũ ngoài nhóm.

| Mã | Tiêu chí nghiệm thu dự kiến |
| --- | --- |
| SP-01 | B mở đủ C/D/E, giao đúng người/quyền và gửi chuông riêng. |
| SP-02 | Bất kỳ nhánh nào chưa tới điểm hợp thì F chưa được mở. |
| SP-03 | Đủ các nhánh của cùng lượt thì mở node kế tiếp theo sơ đồ đúng một lần. |
| SP-04 | Nhánh đang xử lý/bị chặn/bổ sung không reset hoặc đóng nhánh khác; kết quả đã hoàn thành được giữ. |
| SP-05 | Dashboard/chuông/AI/chi tiết hiển thị mọi bước được giao và thao tác đúng step ID/lượt. |
| SP-06 | Giữ tương thích mẫu/hồ sơ cũ; không trộn kết quả giữa các lượt nhóm hoặc nhánh. |
| SP-07 | Ký hiệu/nhãn tách-hợp khác rõ bước thường; số nhánh hoàn thành và danh sách đang chờ khớp dữ liệu. |
| SP-08 | Gửi lặp hoặc hoàn tất đồng thời không tính nhánh hai lần, mở F hai lần hay phát thông báo trùng. |

### B. Thiết kế kỹ thuật

#### Thiết kế DB cần giữ

```mermaid
erDiagram
    ho_so_quy_trinh ||--o{ luot_song_song : "FK hồ sơ/công ty"
    luot_song_song ||--|{ nhanh_song_song : "FK lượt/hồ sơ/công ty"
    nhanh_song_song o|--o{ buoc_xu_ly_quy_trinh : "FK nullable nhánh/hồ sơ/công ty"
```

- `luot_song_song` mới lưu cặp node tách/hợp, thời điểm mở/đóng. Mỗi hồ sơ có tối đa một lượt chưa đóng (chưa hỗ trợ lồng nhóm).
- `nhanh_song_song` mới lưu từng đường ra bắt buộc và thời điểm đến hợp; unique lượt + đường ra. Toàn bộ nhánh được tạo trong giao dịch mở nhóm, dựa trên sơ đồ bất biến của phiên bản mẫu. Nhánh đã đến không được đặt lại trạng thái hoặc xóa.
- `buoc_xu_ly_quy_trinh.nhanh_song_song_id` nullable; unique bước mở theo nhánh. Với NULL vẫn giữ unique một bước PENDING/BLOCKED theo hồ sơ. Trigger khóa hồ sơ, chặn bước ngoài nhóm khi lượt còn mở và chặn đóng lượt thiếu nhánh.
- Bước mẫu vẫn chỉ là TASK/APPROVAL; gateway không tạo bước giao người. Một node quay lại dùng dòng bước cũ, tăng `updated_at` đơn điệu; lịch sử giữ mọi lượt và ID nhánh/lượt. Khi quay lại cả nhóm sau F, tạo lượt và nhánh mới, không dùng lượt đến hợp cũ.
- Các thao tác giữ khóa công ty/hồ sơ hiện có. Nhánh dùng `stepId` + `stepVersion`, kiểm lại người và quyền trong transaction; không xung đột chỉ vì nhánh khác làm thay đổi phiên bản hồ sơ.
- Hủy toàn hồ sơ dùng quyền MANAGE và thao tác hiện có: hủy bước còn mở, đóng lượt, giữ nhánh đã xong và lịch sử. Chưa cho phát hành đường END/từ chối trong nhánh; không tự suy ra chính sách hủy những nhánh khác. Quyền đọc/thao tác, chuông và phạm vi công ty dùng lại hệ thống hiện có; không thêm quyền mới.
- Không thêm tệp/bằng chứng cho nhánh trong đợt này. [Plan tài liệu/QR](WORKFLOW-DOCUMENT-QR-CHECKLIST.md) cần gắn tài liệu sinh tại bước với ID bước, nhánh/lượt khi triển khai; QR hồ sơ vẫn trỏ cùng hồ sơ.

#### Triển khai và kiểm chứng

- [x] Đối chiếu hành vi cũ và chốt ALL; giữ nguyên luồng chỉ chọn một đường nối, không thêm ANY hoặc ngưỡng.
- [x] Schema Prisma validate/generate; migration `20261130100000_nhanh_song_song` thêm hai bảng, FK nullable và các ràng buộc thay thế. Đã backup/khôi phục DB tạm, thử migration trên bản sao và áp dụng local thành công; 47 migration hiện đồng bộ.
- [x] Thêm validator cặp split/join, cấm vào giữa nhánh, nhánh chéo, đi tắt ra END, nhóm lồng; cho trả bổ sung trong nhánh. Palette/canvas dùng hình thoi dấu cộng và nhãn tách/hợp; mô phỏng mở mọi nhánh, đếm số nhánh đến hợp, có quay lại.
- [x] Engine giao mọi nhánh, chờ đủ rồi mở node sau hợp nguyên tử cùng lịch sử/thông báo. Chống gửi lặp/phiên bản cũ, không reset kết quả nhánh khác.
- [x] Hồ sơ chọn bước trong danh sách đồng thời, ưu tiên việc được giao cho tài khoản; lỗi quyền theo từng bước; tiến trình hiển thị nhánh chờ và x/n. Danh sách “Được giao” xét mọi bước; chuông gộp hồ sơ và đếm nhiều bước của người nhận. Dashboard đã dùng điều kiện `some`; đề xuất từ chat theo [luồng xác nhận Quy trình](#quy-trình-trong-chat).
- [x] 20 unit tests qua, gồm cấu trúc nhánh, sáu thứ tự hoàn thành/mô phỏng và hồi quy sơ đồ/tiến trình. 7 ca integration song song và 26 ca hồi quy vật tư qua: sáu thứ tự, vòng bổ sung, hai nhánh cuối đồng thời, hai lượt nhóm, gửi lặp, quyền/công ty/chuyển giao/vật tư, hủy, ràng buộc DB và rollback lịch sử; vật tư chỉ xuất một lần sau khi F hoàn tất. Log trong `outputs/workflow-parallel-20261130/` (ngoài Git).
- [x] Playwright/Chrome: 2 ca mới qua (palette/cặp tách-hợp/mô phỏng ALL; xử lý qua các tài khoản, hộp việc được giao, chờ 2/3, mobile 390px và mở F); 14 ca hồi quy workflow/taxi qua. Đã xem ảnh desktop/mobile và ký hiệu thoi dấu cộng, không tràn trang. Lần đầu ca cũ bị timeout do biên dịch trang lạnh; lần chạy lại qua. `tsc --noEmit`, ESLint các tệp thay đổi, Prisma validate và diff check qua.
- [x] Backup local khôi phục thành DB riêng thành công; đối chiếu hash/số dòng của 35 bảng nghiệp vụ trước/sau migration giữ nguyên (bỏ cột FK mới nullable khỏi phép so sánh). Hai bảng mới rỗng trên local, không seed/grant/demo vào dữ liệu người dùng. Đã khởi động lại dev tại cổng 4000 để nạp Prisma Client mới; trang đăng nhập trả HTTP 200. Đường backup, DB phục hồi và log nằm trong `outputs/workflow-parallel-20261130/local-result.json`. Khôi phục bằng `pg_restore` sang DB riêng và chuyển kết nối theo quy trình backup, không chạy rollback phá dữ liệu.
- [ ] Triển khai VPS và nghiệm thu vận hành cùng người phụ trách. Chưa hỗ trợ nhóm lồng, ANY/ngưỡng hoặc kết thúc từ chối bên trong nhóm.

## Thiết kế DB cần giữ

- Chuông dùng lại bảng nhận theo tài khoản. Migration `20261127183000_thong_bao_quy_trinh` gắn sự kiện với đúng hồ sơ và công ty. [Cột, khóa và cách gộp thông báo](TASK-MANAGEMENT-CHECKLIST.md#db5-bảng-thong_bao_cong_viec).

- `mau_quy_trinh.so_do JSONB` giữ các node, đường nối, nhãn, vị trí, cấu hình người và đầu ra cho từng phiên bản. Cách chọn người `REQUESTER` trỏ đến người mở hồ sơ. Với mẫu cũ, `so_do IS NULL` chọn động cơ tuần tự. Khi phát hành mẫu sơ đồ, các bước người xử lý được ghi vào bảng bước mẫu trong cùng giao dịch.
- Năm bảng gồm `mau_quy_trinh`, `buoc_mau_quy_trinh`, `ho_so_quy_trinh`, `buoc_xu_ly_quy_trinh`, `lich_su_quy_trinh`. FK kép bảo đảm cùng công ty, bước thuộc đúng mẫu/hồ sơ, dùng Restrict; `tai_khoan` có unique `(id, company_id)` để tham chiếu cùng công ty.
- Migration `20261105090000_quy_trinh_thu_nghiem` thêm bảng/enum/ràng buộc và 5 quyền WORKFLOW, không cấp role tự động. Mã hồ sơ do sequence `so_thu_tu_ho_so_quy_trinh` cấp; không thay ID/mã dữ liệu lõi.
- Partial unique: một mẫu PUBLISHED cho mỗi mã/công ty; một bước PENDING/BLOCKED cho mỗi hồ sơ. Trigger giữ mẫu/bước phát hành bất biến, nội dung hồ sơ đã gửi và lịch sử chỉ ghi thêm. Chuyển trạng thái, thứ tự bước và quyền vẫn kiểm tra trong transaction action.
- Lịch sử giữ tài khoản, nhân sự và tên tại thời điểm thao tác; thời gian cập nhật chỉ cấp khi tạo. Không sửa/xóa qua ứng dụng; kiểm thử chỉ dọn tenant giả trong transaction riêng, không tắt trigger cho kết nối ứng dụng.
- Thứ tự khóa: hàng công ty → advisory phân quyền `(260126, companyId)` → hàng hồ sơ. Trạng thái, phân công và lịch sử cùng commit. Schema/luồng chi tiết tại [Thiết kế quy trình](../THIET-KE-QUY-TRINH.md); phạm vi chạy được của sơ đồ nêu ở mục trình thiết kế.

### Lưu câu trả lời của biểu mẫu động

**Đã triển khai biểu mẫu văn bản trên local.** Giữ quan hệ hiện có: mỗi hồ sơ trỏ đến đúng một phiên bản mẫu và có các bước xử lý. Mỗi lần người dùng chuyển bước được ghi thành một sự kiện lịch sử. Chỉ cần hai cột JSONB mới cho cả phiếu khởi tạo và chức năng lưu dở tại bước.

| Dữ liệu | Vị trí | Cách lưu |
| --- | --- | --- |
| Danh sách trường theo node | Mở rộng cấu hình trong `mau_quy_trinh.so_do` hiện có | Mảng có thứ tự, mỗi trường có mã ổn định, nhãn, kiểu và thuộc tính bắt buộc. Đổi nhãn giữ mã. Hồ sơ đọc định nghĩa từ phiên bản mẫu đã chọn. |
| Câu trả lời khi lập hồ sơ | Thêm `ho_so_quy_trinh.du_lieu_khoi_tao JSONB NULL` | Đối tượng mã trường → chuỗi văn bản. Nháp cho phép thiếu trường. Khi gửi, máy chủ đối chiếu trường, kiểu, giới hạn và giá trị bắt buộc với mẫu. Mở rộng trigger bảo vệ nội dung đã gửi cho cột này. |
| Câu trả lời đang soạn ở bước | Thêm `buoc_xu_ly_quy_trinh.du_lieu_nhap JSONB NULL` | Người đang được giao lưu dở theo ID và phiên bản bước. Chuyển giao trong cùng lượt giữ nháp. Khi đi vòng về bước cũ, khởi tạo nháp cho lượt mới. Nhánh song song có bước riêng. |
| Câu trả lời đã nộp ở bước | Bổ sung vào `lich_su_quy_trinh.chi_tiet` của sự kiện chuyển bước hiện có | Ghi bản đầy đủ của lượt nộp cùng giao dịch chuyển trạng thái, trước khi mở lượt kế tiếp. Mỗi lần quay lại dùng chung bản ghi bước xử lý nhưng lịch sử giữ riêng từng lần nộp, người và thời điểm. |

Tiêu đề, nội dung chung, người gửi, phòng và trạng thái tiếp tục dùng cột hiện có. Hai cột mới cho phép NULL để hồ sơ cũ đọc được nguyên trạng. Có thể lọc theo mã trường trong JSONB và chỉ bổ sung chỉ mục cho các truy vấn thường dùng. Cách gắn dữ liệu qua mã trường cũng được Camunda sử dụng. JSONB là lựa chọn lưu trữ của SGDERP. [Camunda – Data binding](https://docs.camunda.io/docs/components/modeler/forms/configuration/forms-config-data-binding/) · [PostgreSQL 17 – JSONB](https://www.postgresql.org/docs/17/datatype-json.html)

- [x] [Migration biểu mẫu văn bản](../../prisma/migrations/20261202170000_bieu_mau_van_ban_quy_trinh/migration.sql) đã chạy trên bản khôi phục PostgreSQL 17 và DB local. Sau khi cập nhật, 9 hồ sơ và 19 bản ghi bước cũ có dữ liệu biểu mẫu NULL. Đã kiểm tra trigger chặn đổi phiếu đã gửi. Prisma đã sinh lại client và đối chiếu không có chênh lệch trong schema Quy trình.
- [x] Kiểm chứng trên DB riêng đạt 35 kiểm thử đơn vị Quy trình và 21 ca tích hợp về nhánh song song, phiếu Word/PDF và chat. Bốn ca Chrome đã kiểm tra thiết kế và nhập lại mẫu, lưu dở và nộp lại khi trả bổ sung, mở mẫu mua sắm và hoàn tất luồng cũ qua chuông thông báo. TypeScript và ESLint cho phần thay đổi đạt.

## Danh mục mẫu quy trình

### A. Đặc tả yêu cầu

**Đã triển khai.** Tab mẫu gom các phiên bản cùng mã để người dùng tìm đúng mẫu và người quản lý thấy bản đang dùng cùng các bản còn soạn. Phần chi tiết mở khi chọn mẫu. Tham khảo cách SAP Fiori tìm và lọc danh sách, cùng cách IBM Carbon đặt thao tác theo từng dòng. [SAP Fiori – List Report](https://www.sap.com/design-system/fiori-design-web/v1-142/page-types/floorplans/when-to-use-which-floorplan) · [IBM Carbon – Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines)

| Tiêu chí | Hành vi cần đạt |
| --- | --- |
| M1 · Tìm mẫu | Mỗi mã xuất hiện một lần trên máy tính và điện thoại. Mặc định **Đang dùng và nháp**. Mã chỉ còn các phiên bản đã ngừng dùng nằm trong **Đã ngừng dùng** và **Tất cả trạng thái**. Tìm theo tên hoặc mã. Khi một mã có cả bản phát hành và nháp, cả hai bộ lọc tương ứng đều tìm được mã đó. |
| M2 · Quản lý phiên bản | Quản trị đủ quyền có thể tạo mẫu. Mở một mã để chọn phiên bản, xem sơ đồ, sửa hoặc phát hành bản nháp đã chọn. **Ngừng dùng** nằm trong menu của bản đang phát hành và cần xác nhận. |
| M3 · Lập hồ sơ | Người có quyền tạo hồ sơ chọn **Dùng mẫu** trên dòng đang phát hành để mở phiếu với đúng phiên bản. Người chỉ xem có thể đọc sơ đồ trong phạm vi được cấp. Liên kết đến một phiên bản mở đúng sơ đồ nếu người dùng có quyền xem. |
| M4 · Phòng chủ quản | Quản trị mẫu chọn một phòng trong công ty hoặc để trống. Bản sao kế thừa lựa chọn. Trưởng phòng có thể gắn mẫu đã phát hành vào hạng mục khi kế hoạch còn nháp. |
| M5 · Xóa vĩnh viễn | Quản trị mẫu mở menu của phiên bản chưa có hồ sơ và chưa liên kết hạng mục kế hoạch năm, kiểm tra tên, mã và số phiên bản rồi xác nhận. Áp dụng cho cả nháp, đang phát hành và đã ngừng dùng. Mỗi lần chỉ xóa đúng một phiên bản. |

### B. Thiết kế kỹ thuật

- [x] Dùng mã để nhóm danh sách và ID phiên bản cho từng thao tác, kể cả mở bản nháp vừa lưu hoặc vừa sao chép. Máy chủ lọc dữ liệu theo công ty và quyền. **Dùng mẫu** dành cho tài khoản có quyền tạo hồ sơ, gắn nhân sự đang làm việc và có phòng ban. [Thiết kế quy trình](../THIET-KE-QUY-TRINH.md)
- [x] M5 · Máy chủ kiểm lại quyền quản trị mẫu, công ty, phiên bản và liên kết khi xóa, ghi nhật ký trong cùng giao dịch. Thao tác quản lý mẫu không phát thông báo xử lý hồ sơ. Không dùng AI để quyết định điều kiện xóa.
- [x] **Thiết kế DB cần giữ.** [Migration xóa phiên bản chưa dùng](../../prisma/migrations/20261223103000_xoa_phien_ban_quy_trinh_chua_dung/migration.sql) chỉ xóa theo mẫu đối với bước mẫu. Giữ khóa ngoại chặn xóa khi có hồ sơ ở bất kỳ trạng thái nào hoặc hạng mục kế hoạch tham chiếu. Trigger vẫn chặn sửa nội dung và xóa trực tiếp bước mẫu đã phát hành. [PostgreSQL – Foreign Keys](https://www.postgresql.org/docs/17/ddl-constraints.html#DDL-CONSTRAINTS-FK)
- [x] M5 · Đã sao lưu, khôi phục và thử trên PostgreSQL riêng. [10 ca tích hợp](../../tests/integration/workflow-parallel.test.cjs) đạt, gồm xóa đúng phiên bản, kiểm tra quyền, dữ liệu cũ, liên kết phát sinh sau khi tải danh sách và nhật ký. DB local sau cập nhật giữ 14 phiên bản, 82 bước mẫu và 9 hồ sơ. Prisma đối chiếu không có chênh lệch.
- [x] M1–M3 và M5 · Cả ba ca Chrome danh mục đạt. Đã kiểm tra bộ lọc mặc định, mở liên kết đã ngừng dùng, hủy thao tác, xóa từng trạng thái và ẩn lệnh xóa khi có hồ sơ. Đã kiểm tra hộp xác nhận trên [máy tính](../../outputs/workflow-delete-ui-20261223/final/workflow-danh-mục-ẩn-mẫu-đ-db618-phiên-bản-không-có-liên-kết-system-chrome/xoa-phien-ban.png) và [điện thoại](../../outputs/workflow-delete-ui-20261223/final/workflow-danh-mục-ẩn-mẫu-đ-db618-phiên-bản-không-có-liên-kết-system-chrome/xoa-phien-ban-mobile.png). Đạt 42 kiểm thử đơn vị Quy trình, TypeScript và ESLint phần sửa.
- [x] M4 · Đã kiểm tra với PostgreSQL việc gán, bỏ gán, giữ phòng khi lưu qua luồng cũ, sao chép phiên bản và từ chối chọn phòng khác công ty. Trên Chrome, quản trị viên đã chọn HCNS, thêm tháng đề nghị cấp ở khối Bắt đầu và lưu bản nháp thành công. [Chọn phòng chủ quản](../../outputs/annual-workflow-binding-qa/thiet-ke-phong-chu-quan.png) · [Thêm tháng trên phiếu](../../outputs/annual-workflow-binding-qa/thiet-ke-thang-de-nghi-cap.png) · [Thiết kế DB và kiểm chứng bên kế hoạch](ANNUAL-PLANNING-CHECKLIST.md#b2-thiết-kế-db-cần-giữ)
- [x] M1–M3 đạt trong hai ca Playwright dành cho danh mục. Bốn phiên bản cùng mã, kể cả bản đổi tên, hiển thị trên một dòng. Đã kiểm tra tìm tiếng Việt không dấu, lọc, mở liên kết đúng phiên bản, chọn đúng nháp và lập hồ sơ lưu đúng ID bản phát hành v2. Trang vừa màn hình rộng 320 và 390 px. Tài khoản chỉ xem có đúng thao tác được cấp. Quản trị viên sao chép phiên bản, hủy hoặc xác nhận ngừng dùng đúng bản đã chọn. Các luồng tạo mẫu, phát hành, gửi hồ sơ, duyệt, hoàn tất và đặt taxi cũng đã chạy đạt. [Kiểm thử Quy trình](../../tests/e2e/workflow.spec.ts)

## Trình thiết kế sơ đồ mẫu

### A. Mẫu để dùng thử

Trong **Quy trình → Mẫu quy trình → Tạo mẫu → Tùy chọn mẫu → Dùng mẫu tham khảo**, quản trị viên chọn một sơ đồ, sửa các bước và gán người theo công ty. Nhân viên chọn **Dùng mẫu** trên bản đang phát hành để lập hồ sơ. Mỗi lần trả bổ sung tiếp tục trên cùng mã hồ sơ.

Quản trị viên tạo mẫu theo trục từ trên xuống. Khi tạo, sửa nháp hoặc lập lại hồ sơ, người lập nhập nội dung bên trái và xem cùng sơ đồ bên phải. Trên điện thoại, phần nhập liệu nằm trước sơ đồ. Nút **Lưu hồ sơ nháp** nằm ở chân khung. Người dùng có thể xem toàn chiều rộng hoặc đọc ở 100% và cuộn trong sơ đồ.

- [x] Khi mở mẫu, căn giữa theo chiều ngang toàn bộ khối, nhãn và đường quay lại nếu đủ chỗ. Vị trí căn ban đầu thích ứng với chiều rộng vùng vẽ. Trong khi chỉnh sửa, giữ vị trí kéo thả và cho phép dùng khoảng trống bên trái. Khi khung hẹp, có thể cuộn trong sơ đồ.
- [x] Trình thiết kế dành chiều cao còn lại cho vùng vẽ. Thanh trên giữ tên và các lệnh thường dùng, **Thông tin mẫu** mở mã và mô tả, **Tùy chọn mẫu** chứa mẫu tham khảo và nhập/xuất. Thư viện khối thu gọn được ở bên trái, điện thoại dùng **Thêm khối**. Thuộc tính và mô phỏng nằm bên phải trên màn hình rộng, bên dưới sơ đồ khi màn hình hẹp.
- [x] Menu tại nền cho thêm khối đúng vị trí hoặc xem vừa toàn sơ đồ. Menu của khối cho sửa, đổi tên, thêm bước kế tiếp, nối tới bước có sẵn hoặc xóa. Menu của đường nối cho sửa nhãn, cấu hình thông tin cần nhập khi bước nguồn hỗ trợ, chèn bước hoặc bỏ đúng đường đang chọn. Chuột phải, nút **⋯** và **Shift+F10** đều mở được menu. Việc thêm, sửa, chèn hoặc xóa có thể hoàn tác.
- [x] Dùng chung ký hiệu sự kiện, tác vụ và cổng cho cả thiết kế và hồ sơ. Mũi tên chạm biên của vòng tròn hoặc hình thoi. Quy ước ký hiệu tại [rule Quy trình](../../.agents/rules/WORKFLOW-RULES.md#trình-bày-trực-quan).
- [ ] **Đề xuất nút Dọc / Ngang** trên thanh công cụ xem sơ đồ. Mặc định Dọc. Khi đổi hướng, trình duyệt tự xếp lại các khối, cổng nối và nhãn, đồng thời giữ bước đang xem. Khi quay về Dọc, khôi phục vị trí quản trị viên đã bố trí. Lựa chọn của người xem tách khỏi bản thiết kế dùng chung. Nếu sau này cần lưu hướng mặc định cho cả mẫu, bổ sung giá trị ngang cho định dạng JSON hiện có.

| Mẫu | Luồng chính | Khi có ngoại lệ | Kết quả |
| --- | --- | --- | --- |
| Đề xuất nội bộ | Nhân viên gửi → trưởng phòng quyết định trong thẩm quyền hoặc trình giám đốc | Một trong hai cấp có thể yêu cầu bổ sung hoặc từ chối có lý do | Hồ sơ giữ quyết định cuối và người quyết định |
| Gửi chuyển phát | Người gửi khai thông tin bưu gửi → hành chính tiếp nhận → giao cho hãng và ghi mã vận đơn → theo dõi phát | Trả yêu cầu để sửa địa chỉ hoặc ghi nhận bưu gửi đã hoàn về | Đã phát, có người nhận và thời điểm, hoặc đã nhận lại hàng hoàn |
| Yêu cầu mua sắm | Nhân viên nêu nhu cầu → trưởng phòng duyệt → thu mua lấy báo giá → trưởng phòng chọn phương án | Trả nhu cầu cho người đề nghị, hỏi lại báo giá hoặc dừng mua | Nhà cung cấp và báo giá được chọn để làm căn cứ lập đơn mua |
| Cấp và bàn giao thiết bị | Nhân viên đề nghị → trưởng phòng duyệt → IT ghi mã thiết bị và bàn giao → người nhận xác nhận | Người nhận báo lỗi để IT xử lý rồi bàn giao lại | Ghi nhận thiết bị thực nhận và từng lượt bàn giao |
| Chuẩn bị đón nhân sự mới | HCNS xác nhận lịch → Hành chính, IT và phòng tiếp nhận chuẩn bị song song → HCNS gửi hướng dẫn nhận việc | Nhánh xong trước chờ tại cổng Chờ tất cả | Đủ chỗ ngồi, máy và tài khoản, người hướng dẫn trước khi gửi thông tin cho nhân sự mới |

Thẩm quyền duyệt mua và một người hành chính theo dõi bưu gửi từ đầu đến cuối là cấu hình để thử. Quản trị viên có thể điều chỉnh nhân sự, đường đi và yêu cầu nhập liệu trước khi sử dụng trong đơn vị.

| Loại khối | Tình trạng và cách dùng |
| --- | --- |
| Bắt đầu, Kết thúc | Xác định đầu vào và kết quả của từng nhánh. |
| Thực hiện, Phê duyệt | Người được giao thao tác và chọn đường tiếp theo. Một nhánh có thể yêu cầu nhập một giá trị, ví dụ mã vận đơn hoặc lý do trả bổ sung. Cả bốn mẫu tham khảo dùng được với bốn loại khối này. |
| Điều kiện | Có trong trình thiết kế và mô phỏng. Để phát hành bước tự rẽ nhánh cần bổ sung bộ đánh giá điều kiện. |
| Tách song song, Chờ tất cả | Mở các nhánh đồng thời, sau đó đợi đủ kết quả của cùng lượt trước khi chuyển sang bước đã nối. Hai cổng mang dấu + và nhãn riêng. |

### Phiếu khởi tạo và nội dung làm việc tại bước

**Đã triển khai trường văn bản một dòng và nhiều dòng cho Bắt đầu, Thực hiện và Phê duyệt.** Phiếu khởi tạo có thể thêm **Tháng đề nghị cấp**. Người lập chọn tháng và năm. Giá trị được lưu trong JSON hiện có và dùng khi tổng hợp hồ sơ vào hạng mục kế hoạch. Trong bảng thuộc tính khối, quản trị viên đặt nhãn, thứ tự và trường bắt buộc. Khi mở hồ sơ, ERP hiển thị các trường của đúng phiên bản đã phát hành. [Thiết kế lưu câu trả lời](#lưu-câu-trả-lời-của-biểu-mẫu-động) · [Camunda – liên kết biểu mẫu](https://docs.camunda.io/docs/components/hub/workspace/modeler/modeling/advanced-modeling/form-linking/)

| Nơi cấu hình | Người dùng thao tác | Khi kiểm tra |
| --- | --- | --- |
| **Bắt đầu → Phiếu khởi tạo** | Nhập tiêu đề và các trường của mẫu. Ô nội dung chung cho phép ghi thêm. Mẫu chưa cấu hình trường vẫn dùng phiếu tiêu đề và nội dung. | Lưu nháp được khi còn thiếu câu trả lời. Gửi hồ sơ yêu cầu điền đủ và chốt bản đã nộp. |
| **Thực hiện hoặc Phê duyệt → Biểu mẫu tại bước** | Người được giao điền, lưu dở rồi trở lại làm tiếp. Trong lịch sử, mỗi lượt có câu trả lời và người nộp. | Khi hoàn tất bước, máy chủ kiểm tra các trường bắt buộc. Người thiết kế có thể cho một đường trả bổ sung đi khi phiếu chưa đủ, đồng thời yêu cầu lý do. Đường đi đến Kết thúc từ chối cho nhập lý do khi biểu mẫu chưa đầy đủ. |

Mẫu tham khảo **Duyệt yêu cầu mua sắm** có các trường khởi tạo về mặt hàng, số lượng, mục đích, ngày cần và ngân sách. Bước **Thu mua lấy báo giá** có trường riêng về nhà cung cấp, báo giá và điều kiện giao. Giá trị trong phiên bản này là văn bản. Các trường số, ngày, lựa chọn có kiểm tra kiểu và việc đọc/sửa tệp tại bước thuộc đợt sau. [Kế hoạch chứng từ theo lượt](WORKFLOW-DOCUMENT-QR-CHECKLIST.md)

Công cụ AI đọc được câu trả lời đã lưu trên phiếu khởi tạo và đã nộp theo bước trong phạm vi hồ sơ người dùng được xem. Khi AI chỉnh mẫu, cấu hình trường đi theo ID của khối. Trích giá và thời hạn từ tệp rồi đề xuất điền vào biểu mẫu là phương án cho đợt sau.

### Đề nghị thanh toán có bốn ô xác nhận bằng QR nhân sự

Mẫu tham khảo **Đề nghị thanh toán** có bốn bước ký nối tiếp. Trong trình thiết kế, mở **Dùng mẫu tham khảo**, chọn mẫu rồi chỉ định hai nhân sự theo chức vụ trước khi phát hành. Sau khi người lập điền phiếu và gửi, bốn người lần lượt mở hồ sơ và bấm **Ký xác nhận**.

| Lượt | Ô trên phiếu | Phân công |
| --- | --- | --- |
| 1 | Người đề nghị | Người tạo đơn |
| 2 | Trưởng phòng | Quản lý người tạo đơn, theo phòng trên hồ sơ |
| 3 | Kế toán trưởng | Chọn nhân sự giữ chức vụ trong danh bạ |
| 4 | Tổng giám đốc | Chọn nhân sự giữ chức vụ trong danh bạ |

- [x] Chốt hai loại QR. QR trong ô xác nhận dẫn tới nhân sự. QR ở chân trang dẫn tới hồ sơ theo [quy tắc tài liệu](WORKFLOW-DOCUMENT-QR-CHECKLIST.md). Mỗi ô lấy căn cứ từ lượt xử lý đã ghi trong ERP.
- [x] Thêm tùy chọn ký ở bước Thực hiện và Phê duyệt. Mỗi bước bật tùy chọn có một ô trên hồ sơ và phiếu Word/PDF. Ô hiển thị QR dẫn tới `/employees?employeeId={id}`, họ tên và thời điểm của người thực sự ký. Mẫu thanh toán hoàn tất khi tổng giám đốc ký sau ba lượt trước. Một người giữ hai vai vẫn ký từng lượt. Đường từ chối kết thúc hồ sơ và để trống ô của người từ chối.
- [x] Cấu hình phiếu khởi tạo gồm bên thụ hưởng, nội dung, số tiền và loại tiền, hình thức thanh toán, thông tin tài khoản và ngân hàng. Mẫu cho phép lập lại hồ sơ đã bị từ chối theo luồng hiện có.
- [x] Thiết kế DB dùng `mau_quy_trinh.so_do` để lưu lựa chọn `qrSignature` theo node và `lich_su_quy_trinh.chi_tiet.qrSignature` trên sự kiện chuyển bước. Tài khoản, nhân sự, họ tên và thời điểm lấy từ chính sự kiện ký. Khi mở lại bước, ERP yêu cầu ký lượt mới. Hồ sơ cũ tiếp tục dùng phiên bản mẫu đã phát hành.
- [x] Đã thử trên Chrome và DB tách riêng. Bật/tắt tùy chọn trong trình thiết kế, mở lại mẫu, phát hành mẫu thử và dùng bốn tài khoản ký cho tới khi hoàn tất. Kiểm thử máy chủ bao gồm chuyển giao, trả về, từ chối, ký trùng, nhánh song song và xác nhận từ chat. Đã giải mã bốn QR nhân sự và QR hồ sơ ở chân từng trang của [phiếu PDF minh họa](../../outputs/qr-word-review-olhhsi6G/check.pdf).
- [ ] Có thể bổ sung sau khi luồng xác nhận ổn định. AI đọc chứng từ người lập được phép xem và gợi ý bên thụ hưởng, số tiền, số hóa đơn để đối chiếu trước khi gửi.

### Không gian làm việc khi mẫu có nhiều nhánh

**Đã chốt tự xếp một lần khi tạo mẫu.** Bản nháp v3 **QT Xử lý công văn đến** ở local có 30 khối, 52 đường nối. Tại **TGĐ chỉ đạo**, người dùng chọn giao cho một trong sáu phòng hoặc kết thúc vì không cần xử lý. Có sáu đường quay về cùng hàng hoặc hàng trước. Trong khung xem của trợ lý AI, các đường quay của nhiều phòng chạy qua cùng một dải, nhãn dài bị cắt. Trình thiết kế đã có công cụ kéo, vừa khung, 100%, menu chuột phải và mô phỏng. Các cải tiến giao diện dưới đây đang được đánh giá.

| Ưu tiên | Đề xuất | Cách kiểm tra trên mẫu công văn |
| --- | --- | --- |
| 1 | Dùng chung chế độ **Tổng quan / Xem một nhánh** cho khung AI và trình thiết kế. Tìm theo tên bước, chọn phòng hoặc đường đi, xem tên nguồn, điều kiện và đích đầy đủ. | Chọn Ban Pháp chế, theo được đường trưởng ban tự xử lý, đường giao nhân viên và đường quay về khi hủy đề xuất. Trở về tổng quan vẫn thấy đủ bảy lựa chọn. Dùng được bằng bàn phím và màn hình hẹp. |
| 2 | Đã bật cách vẽ đường quay sát nhánh cho mẫu xem thử. Khi bên cạnh có khối chắn hoặc đường khác đã chiếm chỗ, mũi tên đi vòng ngoài. | So sánh hai mẫu local ở mục bên dưới, kiểm tra các đường quay và nhãn tại sáu phòng. |
| 3 | Khi mẫu vẫn rộng, bổ sung bản đồ thu nhỏ để định vị và thu gọn các nhánh theo phòng. Việc thu gọn chỉ thay chế độ xem. | Từ một nhánh có thể trở về điểm chỉ đạo và mở nhánh khác; các mối nối ra ngoài vùng thu gọn vẫn có chỉ dẫn. |

- [x] Đo trên mẫu công văn v3 ở máy Intel i7-7700HQ. Trong Node 24, xếp mới 30 khối bằng mã hiện có mất 0,05 ms ở trung vị. Khi thử vẽ đường quay sát nhánh, tổng chiều dài sáu đường giảm từ 14.424 xuống 1.764 px. Thời gian trung vị tính 52 đường nối tăng từ 0,27 lên 0,32 ms. Đo riêng phần tính toán. [Hình so sánh](../../outputs/workflow-routing-trial/so-sanh-duong-quay.png) · [Số liệu phép thử](../../outputs/workflow-routing-trial/measurements.json)
- [x] Đã tạo bản nháp độc lập **QT Xử lý công văn đến – Đường quay sát nhánh** bằng chức năng nhập thiết kế và lưu nháp của ERP local. Bản này dùng cùng 30 khối, 52 đường nối, vị trí và phân công của mẫu `SD_CVD` v3. Lựa chọn cách vẽ đi cùng sơ đồ khi lưu, xuất và nhập thiết kế. Chrome đã đối chiếu các đường nối hiển thị với kết quả tính trên hai bố cục. [Mở bản nháp xem thử](http://localhost:4000/workflows?template=15#workflow-template-15) · [Mở bản gốc v3](http://localhost:4000/workflows?template=14#workflow-template-14)
- [x] Thử độc lập ELK Layered trong Chrome bằng Web Worker trên cùng máy và mẫu. Trung vị 406 ms khi mở worker mới (10 lượt) và 76 ms khi tái dùng worker (40 lượt). Kích thước sơ đồ khoảng 4.041 × 1.850 px, còn bốn điểm giao giữa các đường không chung nút. Số đo chưa gồm mạng VPS và vẽ giao diện. Thư viện chỉ có trong thư mục thử cục bộ. [Kết quả ELK](../../outputs/workflow-layout-elk-trial-20261201/result.json) · [Tài liệu Eclipse ELK](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)

Tham khảo [Camunda về cách trình bày đường đi](https://docs.camunda.io/docs/components/best-practices/modeling/creating-readable-process-models/).

### B. Dữ liệu và kiểm chứng các mẫu

- [x] Kiểm tra trình thiết kế dọc trên Chrome với mẫu **Chuẩn bị đón nhân sự mới**. Vùng vẽ đạt 1262 × 841 px trên màn hình 1440 × 900, đạt 388 × 741 px trên điện thoại giả lập 390 × 844. Đã thử sửa riêng nhãn đường vào nhánh D, chèn bước và hoàn tác, mở menu bằng chuột, bàn phím và nút **⋯**, cùng thao tác chọn khối trên điện thoại. Đã kiểm tra mẫu mua sắm giữ vị trí khi mở thuộc tính. [Ảnh mẫu ba nhánh](../../outputs/workflow-editor-ux/mau-don-nhan-su.png) · [Thư viện khối trên điện thoại](../../outputs/workflow-editor-ux/thu-vien-dien-thoai.png)
- [x] Bản giao diện này đạt 21 ca đơn vị về sơ đồ, nhánh song song và tiến trình, 17 ca Chrome trên DB thử, TypeScript toàn dự án và ESLint cho phần sửa. Đã chạy hồ sơ qua các mốc 1/3, 2/3 tới F, kiểm tra lưu và phát hành mẫu, nhập/xuất JSON và các lượt trả bổ sung của mẫu taxi. [Kết quả Chrome](../../outputs/workflow-editor-ux/final.log)

- [x] Trên Chrome ở 1600 × 1024, mẫu mua sắm có hai lề 523 px trong vùng vẽ rộng 1556 px, gồm cả nhãn **Từ chối nhu cầu** ở mép phải. Đã thử mở thuộc tính, kéo khối, thả khối sang lề trái, nối và lưu. [Ảnh mẫu mua sắm đã căn giữa](../../outputs/workflow-centered/thiet-ke-mua-sam.png)
- Để đánh giá nút Dọc / Ngang, đã đo riêng phép xếp khối và tính đường nối dọc của bốn mẫu tham khảo trong Node 24.14.1. Trung vị của từng mẫu nằm trong khoảng 0,031–0,043 ms. Thời gian vẽ giao diện và bố cục ngang cần đo trên trình duyệt khi có bản triển khai. [Ví dụ chuyển hướng sơ đồ trong React Flow](https://reactflow.dev/examples/layout/dagre)
- [x] Cùng một sơ đồ dọc được dùng ở trình tạo mẫu, thư viện mẫu, khung tạo hồ sơ và chi tiết xử lý. Chrome đã đối chiếu mẫu Gửi chuyển phát với 7 khối, 7 đường nối, vòng trả bổ sung và hai đầu ra ở 1440 × 980 và 390 × 844. Đã kiểm tra đường nối và nhãn trên cả bốn mẫu. Mở phiên bản ngang đã phát hành giữ nguyên dữ liệu và thời điểm cập nhật. [Ảnh tạo mẫu](../../outputs/workflow-vertical-canvas/01-tao-mau.png) · [Hồ sơ đang xử lý](../../outputs/workflow-vertical-canvas/03-ho-so-dang-xu-ly.png) · [Điện thoại](../../outputs/workflow-vertical-canvas/04-dien-thoai.png)
- [x] Thêm mẫu tham khảo **Chuẩn bị đón nhân sự mới** (`QT_CHUAN_BI_DON_NHAN_SU`) để đánh giá, chưa phát hành. HCNS xác nhận lịch → Hành chính chuẩn bị chỗ ngồi, IT chuẩn bị máy/tài khoản và phòng tiếp nhận bố trí người hướng dẫn → đủ ba kết quả mới giao HCNS gửi hướng dẫn nhận việc. Quản trị chọn ba người phụ trách trước khi mô phỏng và phát hành. Đã kiểm tra định dạng nhập, bố cục đường nối, điều kiện phát hành sau khi chọn người và mô phỏng riêng mẫu ở mốc 2/3 và 3/3. Tham khảo [checklist hội nhập của Dynamics 365 HR](https://learn.microsoft.com/en-us/dynamics365/human-resources/hr-task-mgmt).
- [x] Bộ sơ đồ tham khảo dùng định dạng nhập/xuất thiết kế hiện có. Bản trong ứng dụng để trống nhân sự cụ thể. Chọn mẫu sẽ tạo nội dung để sửa trong trình thiết kế, quản trị viên nhấn **Lưu mẫu nháp** mới ghi dữ liệu. [Thư viện sơ đồ](../../src/lib/workflow-samples.json)
- [x] Đường ra của bước Thực hiện/Phê duyệt có thể khai báo `requiredNoteLabel`. Khi người dùng chọn nhánh đó, máy chủ kiểm tra nội dung trước khi chuyển bước. Lịch sử lưu nhãn cùng câu trả lời của từng lượt. Việc này dùng JSONB và lịch sử hiện có.
- [x] Ô Nội dung yêu cầu hiển thị hướng dẫn của khối Bắt đầu. Đã kiểm tra trên Chrome rằng thay mẫu cập nhật hướng dẫn và giữ tiêu đề, nội dung người dùng đang nhập.
- [x] Đã thử khung tạo hồ sơ với mẫu mua sắm 7 khối trên Chrome ở 1440 × 900, 1024 × 768 và 390 × 844. Chế độ vừa chiều rộng hiển thị đủ các khối, còn ở 100% cuộn được đến khối cuối. Nút lưu vẫn trong tầm nhìn và trang không tràn ngang.
- [x] Chrome đã xác nhận hai cột trên hồ sơ đang xử lý ở 1440 px và trên hồ sơ mua sắm đã hoàn tất `/workflows/627` tại `localhost:4000` ở 1024 và 1680 px. Ở 390 px, phần xử lý hoặc kết quả nằm trên sơ đồ, trang vừa chiều rộng. Đã thử gửi mã vận đơn, lấy lại báo giá và đối chiếu nhánh duyệt, nhánh từ chối. [Ảnh hồ sơ đang xử lý](../../outputs/workflow-record-layout) · [Hồ sơ 627 trên máy tính](../../outputs/workflow-627/may-tinh.png) · [Hồ sơ 627 trên điện thoại](../../outputs/workflow-627/dien-thoai.png)
- [x] Sau khi căn giữa vùng thiết kế, đạt 20 kiểm thử đơn vị và 14 kiểm thử trình duyệt Quy trình. Đã thử lưu, mở lại và nhập tệp thiết kế cũ. Mẫu taxi ghi đủ ba lượt sau hai lần trả bổ sung. Lần kiểm tra tích hợp vật tư khi chuyển sang sơ đồ dọc đã xác nhận hồ sơ sử dụng 2 lọ từ tồn 20 lọ kết thúc với tồn 18 lọ và tra được giao dịch từ lịch sử.
- [x] Đã phát hành bốn mẫu trên DB thử `workflow_samples` bằng trình thiết kế. Đối chiếu đồ thị từng phiên bản đã phát hành với JSON xuất ra. Trình chọn mẫu tham khảo cũng giữ nguyên thiết kế khi người dùng hủy chọn một mẫu thay thế.
- [x] Chrome chạy 9 hồ sơ qua bảy tài khoản thử, kết thúc với 6 hoàn thành và 3 từ chối. Đã thử trưởng phòng trả đề xuất rồi trình giám đốc duyệt, giám đốc từ chối, bưu gửi hoàn về người gửi, hỏi lại báo giá và cấp đổi thiết bị trên cùng hồ sơ. Hồ sơ thứ 10 dừng ở bước bàn giao bưu gửi. Gửi mã vận đơn trống giữ nguyên bước và lịch sử. Hướng dẫn mở lại môi trường tại `outputs/workflow-samples/README.md`.
- [x] Kiểm tra 11 ca đơn vị cho sơ đồ/quyền, 26 ca tích hợp quy trình/vật tư, TypeScript và ESLint phần sửa. Bộ mẫu dùng schema hiện có. Cấu hình kết nối hãng vận chuyển, phát hành đơn mua và cập nhật sổ tài sản thuộc các nghiệp vụ riêng.

Mẫu mua sắm tham khảo cách tách duyệt nhu cầu khỏi phát hành đơn mua của Dynamics 365. Mẫu chuyển phát dùng mã vận đơn để tra cứu theo bưu gửi. [Duyệt yêu cầu mua trên Dynamics 365](https://learn.microsoft.com/en-us/dynamics365/supply-chain/procurement/purchase-requisitions-workflow) · [Mã theo dõi vận chuyển trong Odoo](https://www.odoo.com/documentation/master/applications/inventory_and_mrp/inventory/shipping_receiving/setup_configuration/labels.html)

### Quyền và chức năng của trình thiết kế

| Người dùng | Luồng thao tác tại /workflows | Dữ liệu và quyền |
| --- | --- | --- |
| Quản trị hệ thống | Tạo mẫu hoặc sửa nháp → kéo các khối Bắt đầu, Thực hiện, Phê duyệt, Điều kiện, Kết thúc → nối khối, cấu hình người xử lý, hướng dẫn và đầu ra → kiểm tra và mô phỏng | Cần WORKFLOW MANAGE, ACCOUNTS MANAGE và ROLES MANAGE trên cùng tài khoản. Kiểm tra lại quyền trong giao dịch lưu, sao chép, phát hành, ngừng dùng và xóa phiên bản. |
| Nhân viên | Chọn mẫu đã phát hành → tạo hồ sơ → thực hiện bước đến lượt | Quyền gửi, duyệt và thực hiện vẫn theo người được giao. Mẫu tuần tự cũ mở được trên vùng vẽ. |

- [x] Bản thiết kế đầy đủ xuất/nhập tệp JSON, gồm vị trí, cấu hình, đầu ra dự kiến và đường nối. Mô phỏng cho người thiết kế chọn kết quả tại mỗi bước. Bước Thực hiện và Phê duyệt dùng bốn [cách phân công](../../.agents/rules/WORKFLOW-RULES.md). Khi mở nháp hoặc nhập JSON cũ có kiểu “Nhân sự trên phiếu”, bước đó chuyển thành “Nhân sự cụ thể” và cần chọn lại người từ danh bạ trước khi phát hành. Đã kiểm tra trên Chrome với cả nháp lưu trong ERP và tệp JSON cũ có tên trùng danh bạ. Quy trình thử nghiệm chạy trọn luồng từ gửi đơn, quản lý duyệt đến nhân sự được chọn hoàn tất.
- [x] Soạn nháp trong vùng vẽ toàn màn hình, kéo khối và đường nối, sửa tên, hướng dẫn, phân công và đầu ra của bước đang chọn. Lưu, mở lại, sao chép phiên bản và xuất/nhập nguyên sơ đồ.
- [x] Khi phát hành, kiểm tra cấu trúc, người được chỉ định và các kiểu bước hệ thống có thể chạy. Mẫu có đường quay lại được phát hành nếu vẫn có đường tới kết thúc. Hồ sơ đi theo ID cạnh đã chọn. Lịch sử ghi từng lượt kể cả khi quay lại cùng một bước.
- [x] Migration `20261127170000_so_do_mau_quy_trinh` đã áp dụng trên DB `sdg_erp` sau khi sao lưu, khôi phục thử trên PostgreSQL 17 và thử migration. Số mẫu, hồ sơ, bước chạy và sự kiện đều bằng 0 trước và sau migration. Prisma kiểm tra schema khớp.
- [x] Kiểm thử trên DB riêng đạt 9 ca đơn vị cho sơ đồ/quyền, 13 ca E2E Quy trình và 25 ca tích hợp vật tư. Với tệp QT_TAXI gốc, nháp mở lại sau khi tải lại trang và xuất đúng toàn bộ 5 node, 6 cạnh. Chrome đã chạy cả hai vòng trả của mẫu taxi hiệu chỉnh trên cùng hồ sơ, giữ từng lần bổ sung, kiểm tra người/cạnh/phiên bản và đầu ra. Khi đổi trưởng phòng giữa hai vòng, người cũ đọc lại được quyết định đã xử lý và người mới có quyền duyệt lượt kế tiếp. Nhánh kết thúc từ chối giữ nguyên tồn kho, nhánh hoàn thành ghi nhận vật tư một lần. TypeScript và ESLint cho phần sửa đạt.
- [ ] Người phụ trách nhập mẫu đặt taxi, phát hành và nghiệm thu trên tài khoản thực tế. Việc đặt xe và đối chiếu hóa đơn diễn ra sau khi hồ sơ hoàn thành.

**Các hạng mục mở rộng để đánh giá**
- [x] Thiết kế tham khảo liệt kê 8 hình: bắt đầu, kết thúc, xử lý, phê duyệt, điều kiện, nhập dữ liệu, dữ liệu và điểm nối.
- [x] Đề xuất tách người thiết kế mẫu với người tạo hồ sơ; dữ liệu tự lấy theo người tạo hồ sơ, người đang xử lý, hệ thống, bước trước hoặc danh mục được phép.
- [x] Đề xuất hai luồng giao diện: quản trị viên thiết kế/phát hành mẫu; người dùng chọn mẫu, điền biểu mẫu và tạo yêu cầu/hồ sơ quy trình.
- [x] Đề xuất dashboard ưu tiên “đang đến lượt tôi”; thông báo chỉ là tín hiệu, bước PENDING và quyền tại server mới quyết định khả năng xử lý.
- [x] Đề xuất nguyên tắc phát hành: một điểm bắt đầu, có điểm kết thúc, không có hình rời, nhánh điều kiện có mặc định, phiên bản đã phát hành bất biến.
- [x] Dựng vùng kéo thả bằng React và SVG với thư viện giao diện hiện có.
- [x] Triển khai [biểu mẫu văn bản động](#phiếu-khởi-tạo-và-nội-dung-làm-việc-tại-bước).
- [ ] Triển khai bộ đánh giá điều kiện tự động. Khối Điều kiện hiện có thể lưu và mô phỏng trong trình thiết kế.
- [x] Chuông chung mở `/workflows/[id]` từ thông báo của hồ sơ. Giao bước mới, chuyển giao hoặc trả lại báo tài khoản đủ quyền duyệt/thực hiện của người nhận. Bước bị chặn báo điều phối trong công ty. Hoàn thành hoặc từ chối báo người lập. Hủy hồ sơ đang chạy báo người lập và người đang chờ xử lý. Nháp riêng chỉ phản hồi trên form.
- [x] Dùng chung bảng thông báo với Công việc. Mỗi tài khoản có một thông báo cho mỗi ID lịch sử Quy trình. Mỗi lượt quay lại một bước có ID lịch sử riêng. ERP ghi thông báo trong giao dịch chuyển trạng thái và kiểm tra quyền đọc hồ sơ khi mở từ chuông.
- [x] Sáu ca tích hợp Quy trình trên PostgreSQL riêng đã kiểm tra giao và chuyển lại bước, điều phối bước bị chặn, hoàn thành, từ chối, hủy, gửi đồng thời và rollback khi thiếu tồn. Đã thử tài khoản điều phối chỉ có quyền Quy trình, đánh dấu đã đọc, lọc việc đang chờ và thu hồi quyền trên hồ sơ đã có thông báo.
- [ ] Kiểm thử phân quyền, cùng công ty, phiên bản mẫu, điều kiện nhánh, dữ liệu tự điền và khả năng khôi phục khi migration lỗi.

## Gọi quy trình con

**Đề xuất để đánh giá · chưa triển khai.** Sơ đồ hiện chuyển bước trong một hồ sơ. Liên kết `ho_so_truoc_id` phục vụ lập lại hồ sơ bị từ chối. Khối **Gọi quy trình** đề xuất tạo một hồ sơ riêng theo mẫu đích và nhận lại kết quả. BPMN gọi cách này là *Call Activity*. Camunda mặc định chọn phiên bản mới nhất lúc gọi và cũng hỗ trợ cấu hình ràng buộc phiên bản. [Camunda – Call activities](https://docs.camunda.io/docs/components/modeler/bpmn/call-activities/)

### A. Đặc tả yêu cầu

- Ví dụ thử ở Sao Đỏ: trong đề xuất mua sắm, nhánh Pháp chế gọi mẫu **Thẩm định hợp đồng**. Kế toán tiếp tục kiểm tra ngân sách. Khi thẩm định đạt, nhánh Pháp chế đến **Chờ tất cả**. Khi đủ các nhánh mới mở bước giám đốc duyệt.
- Người thiết kế chọn mẫu đích đã phát hành cùng công ty và nối đường đi theo kết quả. Nếu việc gọi phụ thuộc quyết định của một người, nối lựa chọn của bước Phê duyệt hoặc Thực hiện vào khối gọi. Hồ sơ cha hiện trạng thái chờ, mã hồ sơ con và kết quả. Việc mở nội dung con tuân theo quyền xem riêng.
- Hồ sơ con dùng người tạo đơn và phòng nguồn của cha làm căn cứ cho các cách phân công hiện có. Mẫu con phải phù hợp với người khởi tạo đó. Mỗi bước con kiểm tra phân công và quyền của người xử lý như hồ sơ thông thường.
- Con hoàn thành thì nhánh cha tiếp tục. Trả bổ sung trong con giữ nhánh cha chờ. Con bị từ chối hoặc bị hủy thì đi theo đường xử lý tương ứng đã cấu hình, hoặc dừng để điều phối nếu thiếu đường. Khi hủy cha cần cho người điều phối thấy các hồ sơ con còn chạy để xác nhận phạm vi hủy theo quyền.

### B. Thiết kế kỹ thuật

- Bản đầu ưu tiên gọi một cấp và chờ kết quả. Chọn phiên bản con đang phát hành khi đến khối gọi, lưu phiên bản đó theo lượt. Ưu điểm là mẫu cha dùng được bản con mới mà không cần phát hành lại; hai lượt gọi khác thời điểm có thể dùng hai phiên bản khác nhau. Nếu mẫu đích đã ngừng và chưa có bản thay thế, báo lý do tại bước gọi.
- Tái sử dụng bộ chạy Quy trình. Lưu quan hệ hồ sơ cha, node, lượt kích hoạt và hồ sơ con cùng công ty. Mỗi lượt tạo một con; thử lại cùng lượt trả về con đã có. Khi con kết thúc, ghi kết quả và chuyển nhánh cha đúng một lần. Chỉ truyền nội dung đầu vào đã chọn và kết quả cần trả về. Mỗi hồ sơ giữ lịch sử riêng.
- [ ] Nếu được duyệt, thiết kế quan hệ dữ liệu và quy tắc hủy trước khi sửa schema. Kiểm thử nhánh song song, trả bổ sung, từ chối, hủy, thay phiên bản, quyền xem, chống tự gọi/gọi vòng và xử lý lặp khi gửi lại.

## Khảo sát thông báo và phê duyệt qua Zalo OA — 25/11/2026

### A. Đặc tả yêu cầu

**Đang khảo sát, chưa duyệt triển khai; không thay trạng thái 0% của phân hệ.** Người phụ trách muốn nhận thông báo công việc/bước cần duyệt trên Zalo và xử lý ngay, ví dụ nhân sự xin nghỉ, không đăng nhập ERP lại mỗi lần.

Hai phương án: (1) Mẫu phản hồi nhanh nhận lựa chọn trực tiếp trong tin nhắn, phù hợp chấp thuận đơn giản; (2) nút mở trang xử lý hoặc Mini App để xem hồ sơ/nhập lý do rồi xác nhận. Phương án 2 cần thiết kế liên kết và xác thực danh tính để giảm đăng nhập lặp lại; mở link tự nó không cấp quyền duyệt. Từ chối vẫn cần lý do theo rule hiện có, không thay bằng lý do mặc định. Chỉ đề xuất mẫu nội dung; phải xác nhận Zalo chấp thuận mục đích thông báo/phê duyệt nội bộ trước khi cam kết sử dụng.

Tiêu chí dự kiến: đúng người đang được giao mới xử lý được; không xử lý lại hồ sơ đã xong/hủy/chuyển giao hoặc đã đổi nội dung; phản hồi trên Zalo chỉ được báo là duyệt thành công sau khi ERP lưu; giữ lịch sử chung với thao tác trong ERP. Thông báo có tin nhắn mới/việc mới dùng mẫu phù hợp riêng, không mặc định mọi nội dung đều được gửi.

### B. Thiết kế kỹ thuật

- [x] Đối chiếu tài liệu chính thức: [Mẫu phản hồi nhanh](https://zalo.solutions/news/cap-nhat-moi-ra-mat-mau-phan-hoi-nhanh-thu-thap-phan-hoi-nguoi-dung-ngay-trong-tin-nhan/wj4xuakz8b3b36fpzbq7e6cg) hỗ trợ 1–5 nút, chỉ gửi theo số điện thoại, mỗi tin chọn một lần trong 7 ngày; không ghép nút link vào cùng mẫu. [Webhook](https://docs.zaloplatforms.com/docs/ZBS/quan-ly-template/template-webhook/su-kien-nguoi-dung-phan-hoi-template-phan-hoi-nhanh) có chữ ký, `msg_id`, `tracking_id` và nội dung nút; không trả trực tiếp ID tài khoản ERP. [Quy định duyệt mẫu](https://zalo.solutions/business-message/guidelines/quy-dinh-chung-khi-kiem-duyet-mau-zbs-template-message) cần được đối chiếu với mục đích nội bộ.
- [ ] Chốt phương án, phạm vi pilot, mẫu được duyệt và cách liên kết số Zalo đã xác minh với một tài khoản ERP cụ thể; không gộp quyền của nhiều tài khoản cùng nhân sự.
- [ ] Thiết kế tiếp nhận webhook xác thực chữ ký; ánh xạ thông báo đã gửi → người nhận → hồ sơ/bước/phiên bản; kiểm tra lại quyền, phân công và trạng thái hiện tại trong transaction; chống gửi lại sự kiện và duyệt đồng thời. Dùng chung quy tắc chuyển trạng thái/lịch sử, không cập nhật trạng thái thẳng từ nhãn nút.
- [ ] Thiết kế màn hình bổ sung cho từ chối có lý do/xem tệp; phiên xác thực giới hạn đúng người và tác vụ, không duyệt bằng GET hoặc chỉ dựa vào việc sở hữu đường link. Thông báo xác nhận lựa chọn của Zalo không thay xác nhận nghiệp vụ từ ERP.
- [x] Thiết kế DB cần giữ: `luot_song_song` (lượt tách/hợp) và `nhanh_song_song` (mỗi đường ra bắt buộc, thời điểm đến hợp); bước xử lý có FK nullable `nhanh_song_song_id`. Schema đã validate/generate. Migration đang chờ kiểm chứng và áp dụng. dùng các bảng workflow/lịch sử hiện có; liên kết danh tính, sổ gửi/nhận và chống trùng chưa thiết kế schema/migration. Gửi tin ngoài transaction; ERP là nguồn trạng thái chính, cần xử lý lỗi gửi và thử lại.
- [ ] Kiểm thử tích hợp thật, giả chữ ký, phản hồi lặp, mất quyền, nghỉ việc, chuyển giao, hủy/đổi hồ sơ và lỗi gửi. Chưa tạo kết nối, gửi tin hoặc sửa code/DB trong lượt khảo sát.

## QR liên kết hồ sơ trên tài liệu — plan 28/11/2026

**Đã triển khai kho biểu mẫu và phiếu đầu ra trên bản thử.** Khi hồ sơ hoàn tất, người có quyền xem mở **Kết quả xử lý → Xem và in phiếu** để đọc bản PDF và in từ trình duyệt. Nút **Tải phiếu Word** cung cấp bản Word đã lưu.

Quy tắc sinh phiếu, quyền xem/in, kiểm chứng và kế hoạch mở rộng sang bản in chứng từ theo bước nằm tại [Plan tài liệu và QR quy trình](WORKFLOW-DOCUMENT-QR-CHECKLIST.md).

- [x] Rà mã tài sản/workflow/công cụ tài liệu, ghi quyết định origin vào rule, hoàn thiện plan và nguyên tắc chủ động đề xuất kỹ thuật phù hợp hơn trong AGENTS.md.
- [x] Kho biểu mẫu có phiếu Word mặc định. Đã kiểm chứng trên hồ sơ QT-00000627 và trên hai hồ sơ hoàn tất mới trong DB kiểm thử.
- [x] Phiếu đã phát hành có bản PDF chỉ đọc. Đã đối chiếu hai trang A4 và giải mã QR từng trang của hồ sơ CPN HCM (QT-00000629). Kết quả kiểm thử quyền và nội dung nằm tại plan chi tiết.
- [x] Phiếu và bản in tài liệu đính kèm dùng QR hồ sơ ở góc dưới bên phải mỗi trang. Các định dạng hỗ trợ, kiểm chứng và phần còn lại ghi tại plan tài liệu.

## Cách bắt đầu dùng thử

1. Tại `/roles`, cấp MANAGE quy trình cho quản trị hệ thống thiết kế mẫu; người gửi cần VIEW + CREATE, người duyệt VIEW + APPROVE, người thực hiện VIEW + EXECUTE. Quyền gắn từng tài khoản, không mặc định theo chức vụ.
2. Tại `/departments`, chọn người phụ trách phòng nếu mẫu dùng cách tìm head. Người gửi/duyệt/thực hiện phải gắn nhân sự đang làm việc.
3. Tại `/workflows`, tạo mẫu “Hỗ trợ IT”: bước duyệt bởi phụ trách phòng → bước thực hiện bởi nhân sự IT được chọn. Phát hành rồi gửi một hồ sơ thử. Nếu người gửi cũng là phụ trách phòng, họ xử lý bước duyệt bằng tài khoản đủ quyền.

Quyền được quản lý tại `/roles`; phải kiểm tra grant đang có trước khi cấu hình pilot, không tự cấp lại. DB tại mốc đối chiếu chưa có mẫu/hồ sơ nghiệp vụ. Người phụ trách chọn đối tượng dùng thử trước khi nghiệm thu; không cần đổi schema để cấu hình luồng trên.
