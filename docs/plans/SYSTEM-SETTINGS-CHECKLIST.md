# Cài đặt hệ thống

Cập nhật **30/12/2026**. Đã triển khai tổng quan quản trị và cài đặt AI. Đã có [hạn từng bước Hợp đồng](#han-va-nhac-viec). Đã có mã phát nhắc Hợp đồng. [Cài đặt nguyên tắc và thiết bị](NOTIFICATION-MANAGEMENT-CHECKLIST.md) đang ở bước đề xuất. [Quy tắc cài đặt](../../.agents/rules/SYSTEM-SETTINGS-RULES.md).

Mục lục: [A. Đặc tả yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Thiết kế kỹ thuật](#b-thiết-kế-kỹ-thuật) · [Thiết kế DB cần giữ](#thiết-kế-db-cần-giữ) · [Kiểm chứng](#kiểm-chứng).

## A. Đặc tả yêu cầu

Bấm tên Quản trị để mở `/system`. Menu con cho phép vào thẳng chức năng. Tổng quan chỉ hiện các vùng mà tài khoản được phép sử dụng.

| Vùng | Tác vụ |
| --- | --- |
| Tài khoản và quyền truy cập | Tìm theo tên đăng nhập hoặc người sở hữu tại tổng quan, mở kết quả ở Tài khoản; từ một dòng mở quyền của đúng tài khoản tại Vai trò và phân quyền. |
| Danh mục dùng chung | Mở Vị trí & không gian. |
| Cấu hình hệ thống | Cài đặt thông báo và Quản trị AI theo quyền. Đường dẫn cũ `/settings` ưu tiên AI nếu có quyền, nếu chỉ quản lý hạn thì vào Thông báo. |
| Theo dõi hoạt động | Mở nhật ký 7 ngày qua. Tìm, lọc phân hệ, chuyển trang trong cùng khoảng thời gian. Menu Nhật ký mở mọi thời điểm. |

| Tác vụ AI | Kết quả |
| --- | --- |
| Sửa key/model | Dùng dữ liệu, kho mã hóa và action AI hiện có; kiểm tra/lưu/tạm dừng tại trang riêng |
| Cấp/gỡ quyền | Checkbox Quản lý kết nối & model AI tại `/roles`; kiểm tra menu, URL và action theo DB |
| Các nhóm khác | Thông tin chung, tích hợp, thông báo, bảo mật, lưu trữ theo [định hướng](../THIET-KE-QUAN-TRI-AI.md#đề-xuất-đưa-ai-vào-khu-cài-đặt-hệ-thống--16112026); chưa tạo form hoặc menu trống |

Đã triển khai theo yêu cầu người phụ trách: [model theo tác vụ](#model-theo-tác-vụ--triển-khai-17112026), đã kiểm chứng kỹ thuật với API mô phỏng. Quản trị chọn model riêng cho từng loại việc tại trang AI; tác vụ chưa cấu hình dùng model mặc định.

```mermaid
flowchart LR
    R["Phân quyền vai trò"] --> P["Quyền DB hiện hành"]
    P --> A["Quản trị AI"]
    A --> G["Kiểm tra quyền, công ty, phiên bản"]
    G --> C["Lưu cấu hình và audit"]
    C --> D["Chat đọc cấu hình mới"]
```

Quyền quản trị kết nối độc lập quyền dùng chat và tài sản/vị trí; không mở chat cho mọi người quản trị AI. Đợt chuyển tiếp giữ quyền quản trị kết nối cho đúng tài khoản pilot đã được người phụ trách yêu cầu dùng; kiểm tra role chỉ gán tài khoản đó trước khi cấp riêng, có audit. Migration/seed chỉ thêm catalog, không cấp hàng loạt.

<a id="han-va-nhac-viec"></a>

### Hạn và nhắc việc

**Bước 1 · Hạn từng bước PC01.** Đã triển khai [HĐ-21](CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) theo công ty. Đã có [tác vụ nhắc PC01](NOTIFICATION-MANAGEMENT-CHECKLIST.md#phat-nhac). Gửi điện thoại, lịch nghỉ lễ và các nguồn khác để sau.

**Cài đặt → Thông báo → Hợp đồng.** Quyền `CONTRACT / MANAGE_DEADLINES / ALL` mở [trang cài đặt](../../src/app/(dashboard)/settings/deadlines/page.tsx). Chỉnh độc lập 12 thời lượng theo 5 nhóm. Nhóm Lưu trữ có mục Kiểm tra bản quét mặc định 2 ngày làm việc từ lần nhập gần nhất. Xem thử bằng bước, đơn vị và giờ bàn giao dùng cùng phép tính với hồ sơ. Giá trị mặc định có hiệu lực ngay với lượt mới. Sửa cấu hình giữ nguyên lượt đã giao.

**Phạm vi dùng chung dự kiến.** Mỗi phân hệ xác định hạn, người xử lý, lúc dừng và hồ sơ đích. [Quản lý thông báo](NOTIFICATION-MANAGEMENT-CHECKLIST.md) phụ trách kiểm tra mốc, chống trùng và chuyển tin tới các kênh. Nguồn có thể chỉ cung cấp mốc nhắc theo kỳ.

| Nguồn | Ai xác định hạn | Ví dụ nhắc theo nghiệp vụ |
| --- | --- | --- |
| [Hợp đồng · HĐ-21](CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) | Từng bước tính từ bàn giao thực tế theo thời lượng đã cấu hình | Nhắc các vai trò còn chờ, dừng nhắc đợt đã trả sửa |
| [Phiếu giao việc · CV18](TASK-MANAGEMENT-CHECKLIST.md#nhắc-hạn-và-thông-báo-trên-điện-thoại) | Người giao nhập ngày giờ nếu cần | Tính lùi từ hạn đã nhập. Không có hạn thì vẫn báo giao việc |
| [Việc kế hoạch năm](ANNUAL-PLANNING-CHECKLIST.md#a6-các-phiên-bản-tiếp-theo) | Hạng mục có thể có ngày hạn hoặc chỉ có tháng thực hiện | Có ngày hạn thì qua ngày đó mới xét trễ. Chỉ có tháng thì có thể nhắc tiến độ theo kỳ, không tự đặt ngày trễ |
| Duyệt đề xuất sau này | Từng mẫu xác định bước nào có hạn, thời điểm tính và người phụ trách | Ví dụ ngừng nhắc người duyệt khi đã trả bổ sung, tính lượt mới khi trình lại |

**NV01.** Dùng chung quy tắc cuối tuần theo đơn vị khi nghiệp vụ cần tính ngày làm việc. Giữ [phạm vi lịch hiện tại](TASK-MANAGEMENT-CHECKLIST.md#quy-tac-cuoi-tuan). **NV02.** Mỗi mốc chỉ báo một lần cho đúng người, mở đúng phiếu hoặc lượt xử lý. **NV03.** Khi đổi hạn, giao lại, hoàn thành hoặc mở lại, chỉ nhắc theo dữ liệu còn hiệu lực. Tin nhắc không tự chuyển bước, đổi hạn hay cấp quyền.

Tham khảo [Camunda](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/#scheduling) về tách mốc theo dõi và hạn hoàn thành, [Jira Service Management](https://support.atlassian.com/jira-service-management-cloud/docs/set-up-sla-conditions/) về điều kiện bắt đầu, tạm dừng và kết thúc. Các mốc cụ thể do Sao Đỏ quyết định. Có thể bổ sung bản tóm tắt đầu ngày cho từng người sau khi có dữ liệu hạn, chỉ đọc tên việc, trạng thái và hạn theo quyền. Dùng quy tắc để tính hạn và phát nhắc.

## B. Thiết kế kỹ thuật

<a id="buoc-1-nhac-viec"></a>

### Bước 1 · Kế hoạch thực hiện

- [x] Đã đối chiếu HĐ-21, CV18, hạn theo ngày của hạng mục năm, [Bàn làm việc](../../src/lib/dashboard-inbox.ts) và [chuông theo tài khoản](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ). Hiện chưa có bộ lập lịch nhắc hạn dùng chung.
- [x] Lập [bản thiết kế dữ liệu để rà soát](../THIET-KE-HAN-VA-NHAC-VIEC-HD21.md) theo phương án 2 có cài đặt quản trị.
- [x] **1.1 · Phạm vi.** Xác định các bước cần cài đặt, rà quyền, sao lưu PostgreSQL và phục hồi bản sao riêng trước khi thử migration. Dùng quyền cài đặt riêng theo công ty, không tự cấp hoặc mở quyền xem hồ sơ.
- [x] **1.2 · NV01 cho PC01.** Cài đặt, [xem thử và tính hạn](../../src/lib/contract-deadlines.ts) theo giờ Việt Nam. [Lưu](../../src/actions/contract-deadlines.ts) kèm kiểm tra phiên bản, quyền và nhật ký. Kiểm thử lịch hai đơn vị, 11:30, Chủ nhật, trùng phiên và cách ly công ty.
- [x] **1.3 · NV03 cho PC01.** Gắn hạn ngay trong giao dịch bàn giao, xem tại hồ sơ, Bàn làm việc và tin giao. [Các nhánh PC01](CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) dùng lượt sẵn có.
- [x] Thẻ Hợp đồng có khung **Nguyên tắc thông báo** dưới các ô thời hạn. Phân biệt tin giao hiện có với [các mốc nhắc](NOTIFICATION-MANAGEMENT-CHECKLIST.md#moc-nhac). Khung chỉ cung cấp thông tin. ESLint đạt. Chrome hiển thị bản kết xuất tĩnh của thẻ ở 360 px tối và 1230 px sáng, đủ 11 ô và ba mốc, không tràn ngang.
- [x] **1.4 · NV02 cho PC01.** Đã có [mã phát nhắc](../../src/lib/contract-reminders.ts) và dấu theo tài khoản. [Hai công tắc và giờ nhắc](NOTIFICATION-MANAGEMENT-CHECKLIST.md#quyet-dinh) đang ở bước đề xuất.
- [ ] **1.5 · Nghiệm thu NV01–03.** Đối chiếu [TB01–TB08](NOTIFICATION-MANAGEMENT-CHECKLIST.md#nghiem-thu) và [quy trình mở thử, dừng gửi](NOTIFICATION-MANAGEMENT-CHECKLIST.md#van-hanh) trước khi mở rộng.

### Dashboard quản trị

- [x] Tạo `/system` và skeleton; menu dùng cùng điều kiện hợp quyền với page. ACCOUNTS cần MANAGE; ROLES/LOCATIONS/AUDIT cần VIEW hoặc MANAGE; cấu hình dùng hợp quyền quản trị AI hiện có. Không thêm quyền SYSTEM hoặc tự cấp quyền.
- [x] Dữ liệu: chỉ group/count `tai_khoan`, `vai_tro`, `vi_tri`, `nhat_ky_hoat_dong` trong công ty và mảng được cấp quyền, một snapshot đọc. Không truy vấn khóa AI, mật khẩu hoặc payload audit; không thêm bảng/cột. Số tài khoản cho phép đăng nhập không biểu thị online hay số nhân sự.
- [x] Tìm tài khoản bằng GET `/accounts?search=…`, dùng lại bộ lọc danh sách. `/roles?account=…` mở tab Gán vai trò và tra ID trong dữ liệu đã lọc theo công ty. Form gán vai trò tiếp tục kiểm tra quyền quản lý.
- [x] Thống kê và danh sách nhật ký dùng cùng cách tính 7 ngày gần nhất từ `created_at`. Tham số `period=7d` áp dụng cho cả đếm và phân trang; liên kết quay về `/system`. Lượt tra cứu không phát sinh thông báo.
- [x] Quản trị AI có đường vào trực tiếp, dùng các tab theo quyền hiện hành. Trang tổng quan, tìm kiếm và tra quyền dùng giao diện ERP, không gọi AI.

### Thiết kế DB cần giữ

**Hạn và nhắc việc · [Dữ liệu HĐ-21](../THIET-KE-HAN-VA-NHAC-VIEC-HD21.md).** Hai bảng lưu phiên bản cấu hình và hạn theo nhánh tại phân hệ Hợp đồng. Dùng lại lượt, chuông, nhật ký và phân quyền. Bảng thứ ba lưu [dấu nhắc theo tài khoản](../THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#lan-nhac).

Đợt chuyển trang không thêm bảng/cột; đợt nhiều key mở rộng hai cột/index theo mục bên dưới. Dùng `ket_noi_ai` và kho bí mật theo [thiết kế AI](../THIET-KE-QUAN-TRI-AI.md#kết-nối-pilot--16112026). Thêm catalog `AI / MANAGE_CONNECTIONS / ALL` qua migration, dùng RBAC hiện có. Các quyền AI chưa triển khai không đưa vào ma trận. Payload role cũ thiếu `aiActions` giữ grant AI; truyền mảng rỗng là thu hồi rõ ràng.

Kết nối môi trường chỉ được xem/sử dụng/nhận quản lý ở công ty của tài khoản pilot được bind; quản trị công ty khác phải cấu hình kết nối riêng. Bản ghi DB luôn ưu tiên, không fallback env khi tạm dừng/lỗi kho bí mật.

### Danh sách model tự động — 16/11/2026

Theo yêu cầu người phụ trách: mặc định ô Model là danh sách tìm/chọn, tự tải từ OpenAI bằng khóa đã cấu hình khi mở form kết nối. Khóa mới dùng nút kiểm tra/tải; giữ model đang chọn, không tự chọn hoặc lưu model khác. Có tải lại và nhập thủ công khi khóa thiếu quyền danh sách hoặc mạng lỗi; không ghi danh mục model vào DB. Tái sử dụng action có kiểm tra quyền/công ty/phiên bản và giới hạn lượt, không thêm API endpoint/thư viện.

- [x] Đọc hướng dẫn Next.js/rule và chuyển trường Model sang danh sách; tự tải một lần khi mở, tránh gọi lặp do Strict Mode hoặc lưu chỉ đổi model.
- [x] Kiểm tra Models API thật bằng khóa hiện tại: OpenAI trả 96 model, dropdown có 96 lựa chọn, không lỗi JavaScript; cấu hình/key/model không đổi, không gọi model tạo nội dung.
- [x] 8 E2E cài đặt đạt: tự tải một lần, tìm/chọn rồi lưu, giữ model cũ, khóa mới/lỗi/danh sách rỗng, xung đột hai tab, phân quyền và mobile sáng/tối. Chặn tương tác trước hydration, bỏ kết quả tải khi khóa/phiên bản đã đổi. TypeScript/lint, 227 liên kết/anchor và `git diff --check` đạt; đã xem ảnh dropdown thật và mobile, đồng bộ rule/plan/thiết kế.

### Checklist

- [x] Đã chuyển form quản trị kết nối từ dashboard cá nhân sang trang quản trị AI.
- [x] Backup/khôi phục thử đạt; trên bản khôi phục sạch, migration chỉ thêm một quyền, toàn bộ dữ liệu cũ của 19 bảng và các grant không đổi. Đã áp dụng migration local, schema diff rỗng; không sửa kết nối/khóa/model.
- [x] Đã tạo khu cài đặt, trang AI và điều hướng, chuyển form khỏi chat; có tải lại/bỏ thay đổi và trạng thái kết nối. Đã kiểm chứng desktop/mobile sáng/tối, URL riêng và tải lại/bỏ thay đổi.
- [x] Đã tích hợp quyền riêng vào session/catalog/action/ma trận; guard kiểm tra lại khi lưu/kiểm tra key, tách fallback môi trường theo công ty pilot. TypeScript/lint bước đầu đạt.
- [x] 10 tích hợp cài đặt, 10 tích hợp chat hồi quy, 6 E2E cài đặt, 9 E2E phân quyền và 3 unit phân quyền đạt (38 ca). Đã kiểm tra URL/action trực tiếp, công ty, quyền độc lập, thu hồi trong lúc test key, cấp/gỡ tại ma trận, giữ grant với payload cũ, xung đột hai tab, khóa không lộ và mobile sáng/tối. Đã xem ảnh; chỉnh hộp lỗi để đọc rõ ở dark mode và kiểm tra lại ca giao diện đó đạt.
- [x] Cấp riêng quyền kết nối cho role hiện chỉ gán tài khoản pilot (1 tài khoản), giữ grant cũ và ghi audit cùng transaction. Mở trang cài đặt/AI và checkbox quyền ở local đạt; chat không còn form cài đặt, không sửa key/model hoặc gọi API thật.
- [x] TypeScript/lint cuối, 226 liên kết/anchor trong 11 tài liệu và `git diff --check` đạt. Đã đồng bộ rule/plan/kiến trúc/từ điển DB, giữ ba rule kỹ thuật chung. Đã dừng app thử và dọn đúng DB tạm; backup/log/ảnh giữ cục bộ.

### Quản trị từ chat

- [x] Quản trị viên có quyền MANAGE_CONNECTIONS mở biểu mẫu kết nối và cấu hình từng tác vụ ngay trong chat. Khóa đi từ ô bảo mật tới Server Action quản lý kết nối. Trợ lý có thể điền trước kết nối và model cho một tác vụ. Thẻ chỉ lưu dữ liệu cấu hình công khai và biên nhận. Kịch bản xác nhận tác vụ và chặn sai đích đã thử trên PostgreSQL riêng.

### Model theo tác vụ — triển khai 17/11/2026

- [x] Giữ [hai mã tác vụ Hợp đồng](CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng) để phân biệt nghiệp vụ và lịch sử. Không tự dùng khóa mặc định. [Đối chiếu bản ký](CONTRACT-MANAGEMENT-CHECKLIST.md#doi-chieu-ban-ky) đã dùng kết nối này ở mốc 6, chờ thử với OpenAI thật.
- [x] PC01 mốc 2.1. [Một Trợ lý Hợp đồng](CONTRACT-MANAGEMENT-CHECKLIST.md#trợ-lý-hợp-đồng) cho mỗi công ty. Nhập quy tắc trong một ô, thử bằng dữ liệu mẫu tại ERP và chọn rõ khi cấu hình cũ khác nhau. Xem [kiểm chứng HĐ-14](CONTRACT-MANAGEMENT-CHECKLIST.md#tiến-độ-và-kiểm-chứng).

Đã có mã chọn kết nối/model cho GENERAL (tổng hợp), LOOKUP (chỉ đọc) và DRAFT (soạn hồ sơ/công việc). Người dùng chọn tác vụ trước khi gửi chat. Tác vụ chưa cấu hình kế thừa kết nối/model mặc định; model riêng có đơn giá tùy chọn, không tự xoay key khi lỗi. Dropdown tải từ đúng kết nối; có nhập thủ công. Chi tiết DB/ngân sách và tiến độ nghiệm thu quản lý tại [đợt quản trị API](AI-ASSISTANT-CHECKLIST.md#quản-trị-api-openai-mở-rộng--17112026), không duy trì checklist trùng.

### Nhiều API key OpenAI — 16/11/2026

**Đã triển khai.** Người phụ trách yêu cầu thêm key giữ key cũ, xác nhận chỉ OpenAI. Trang AI có danh sách kết nối, thêm riêng, sửa/thay key riêng và chọn mặc định. Model theo job thuộc đợt 17/11 ở trên. Key `.env` giữ nguyên; trước khi thêm kết nối đầu tiên, máy chủ bảo toàn kết nối môi trường trong kho mã hóa và DB cùng transaction tạo mới. Có thao tác lưu riêng kết nối máy chủ để chuyển sang quản lý tại UI. Không tự xóa biến môi trường.

Thiết kế DB đợt này: mở rộng `ket_noi_ai` với `ten_ket_noi` và `la_mac_dinh`; bỏ unique toàn cột `company_id`, thêm index công ty và partial unique bảo đảm tối đa một mặc định/công ty. Bản ghi cũ giữ ID/secret/model/trạng thái và trở thành mặc định. Không thêm bảng, không xóa dữ liệu. Mỗi bản ghi là một key có thể thay phiên bản, cho phép các key cùng project; không suy ngân sách độc lập theo key. Thiết kế đối soát project của bản đầy đủ phải gom đúng nguồn khi triển khai quota.

`cong_ty (đã có) 1 → N ket_noi_ai (mở rộng)`: FK công ty bắt buộc/Restrict; mặc định có thể tạm dừng và khi đó chat bị chặn. Không fallback môi trường nếu đã có bất kỳ kết nối DB. Thêm key không đổi mặc định đang dùng. Chọn mặc định kiểm tra phiên bản kết nối và mặc định cũ dưới khóa công ty; cập nhật/audit nguyên tử. Mọi đọc/ghi/test theo ID đều kiểm tra công ty/quyền, Models API dùng đúng key của bản ghi đang mở.

- [x] Đọc rule, code, hướng dẫn Next.js; chốt phạm vi nhiều key OpenAI và giữ cấu hình môi trường.
- [x] Backup/khôi phục thử đạt; migration trên DB riêng giữ nguyên 19 bảng (so các cột cũ). Ca migration với hai kết nối cũ thuộc hai công ty giữ ID/secret/version/model/timestamp/trạng thái, đặt mặc định đúng; generate client đạt. Đã backup mới và áp dụng local: 19 bảng giữ nguyên các cột/dữ liệu cũ, schema diff rỗng và partial unique mặc định đúng.
- [x] Danh sách/thêm/sửa/chọn mặc định, bảo toàn key môi trường và kiểm tra model theo kết nối đã có mã. 24 kiểm thử tích hợp (14 cài đặt, gồm chuyển riêng key môi trường + 10 chat hồi quy) đạt trên DB riêng với HTTP mô phỏng: giữ key cũ, đúng nguồn, quyền/công ty, xung đột, unique mặc định, rollback nhập môi trường, tạm dừng và chạy khi bỏ biến key/model khỏi tiến trình thử. TypeScript/lint đạt.
- [x] 9 E2E đạt: giữ các ca cũ và thêm key thứ hai, đổi mặc định, sửa đúng key, nguồn chat đúng, desktop/mobile sáng/tối; đã xem ảnh. Local mở danh sách/form thêm và form kết nối hiện tại đạt, GET Models thật thành công, không lỗi JavaScript và không thay cấu hình/key/model. Đã restart dev để nạp Prisma Client mới.
- [x] Đồng bộ rule/thiết kế/kiến trúc/từ điển DB/router; 231 liên kết/anchor và `git diff --check` đạt. Đã dừng app thử 4135 và dọn đúng DB tạm, giữ app local 4000. Bằng chứng/backup/ảnh tại `outputs/ai-multiple-keys/`; không đổi `.env`, không tạo/revoke key ở OpenAI hoặc gọi tạo nội dung thật.

### Kiểm chứng

- [x] HĐ-21 · [Xem thử hạn kiểm tra bản quét](../../src/components/settings/ContractDeadlineSettings.tsx) theo giờ tải lên gần nhất. [Chrome 320, 390 và 1100 px](../../outputs/pc01-scan-settings.Io9u1K/) với lưu mô phỏng. [Thử lưu DB tách biệt](../../tests/integration/contracts-archive.cjs) đổi 2 thành 3 ngày và thay bản quét.
- [x] HĐ-21 · Chrome mô phỏng 390 px ở bản cũ 11 ô, lưu và đọc lại trên 1300 px. Đã thử hai phiên cùng sửa và đối chiếu, kiểm tra ô tự cập nhật và ô giữ nội dung nhập. [Máy tính](../../outputs/pc01-deadline-Zp0LyJ/desktop-default.png) · [Điện thoại](../../outputs/pc01-deadline-Zp0LyJ/mobile-default.png). Tài khoản chỉ quản lý hạn mở được Thông báo, tài khoản chỉ đọc hợp đồng bị từ chối. Chưa kiểm tra thiết bị thật.

- [x] Tổng quan quản trị (02/12/2026): Chrome trên DB thử riêng. Tìm tài khoản và mở đúng hộp quyền ở chế độ chỉ đọc. Tài khoản chỉ xem nhật ký thấy một vùng và bị chặn khi vào cài đặt AI. Tài khoản có quyền xem mức sử dụng AI vào được qua cả hai đường dẫn. Nhật ký của công ty thử có 27 sự kiện khớp trong tuần, 28 ở mọi thời điểm; tìm, lọc phân hệ và chuyển trang giữ đúng phạm vi công ty. Trang tổng quan vừa chiều rộng 390 px. TypeScript, lint và 15 kiểm thử điều hướng đạt.

Bộ kiểm chứng đợt chuyển trang đã đạt như checklist phía trên. TypeScript và lint các file thay đổi đạt. Dùng DB/app/kho khóa riêng và API mô phỏng; không gọi API thật hoặc thay khóa/model vận hành để kiểm thử. Bằng chứng và backup tại `outputs/system-settings/`.

Đợt dropdown tự động dùng DB/app/kho khóa riêng cho 8 E2E; kiểm tra bổ sung trên local chỉ đọc Models API thật, không lưu cấu hình hoặc gọi tạo nội dung. Đã dừng app thử và dọn đúng DB tạm; app local giữ nguyên. Bằng chứng, ảnh và backup tại `outputs/ai-model-select/`.
