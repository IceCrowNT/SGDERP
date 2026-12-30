# HĐ-21 · Thiết kế dữ liệu hạn và nhắc việc hợp đồng

**30/12/2026 · Đã có cài đặt từng bước và hạn cho lượt mới.** [Migration](../prisma/migrations/20261222040548_pc01_han_tung_buoc/migration.sql) thêm hai bảng và một cột liên kết tùy chọn. [Migration nhắc hạn](../prisma/migrations/20261222100200_pc01_nhac_han/migration.sql) bổ sung mốc và bảng lưu lần nhắc ở mục 5.

## 1. Quan hệ dữ liệu đã triển khai

~~~mermaid
erDiagram
    cong_ty ||--o{ cau_hinh_han_hop_dong : "có"
    tai_khoan ||--o{ cau_hinh_han_hop_dong : "lưu"
    cau_hinh_han_hop_dong |o--o{ han_xu_ly_hop_dong : "áp dụng"
    phien_ban_hop_dong ||--o{ han_xu_ly_hop_dong : "theo đợt và bước"
    han_xu_ly_hop_dong |o--o{ luot_xu_ly_hop_dong : "gắn hạn"
    han_xu_ly_hop_dong ||--o{ lan_nhac_hop_dong : "ghi dấu"
    tai_khoan ||--o{ lan_nhac_hop_dong : "nhận"
~~~

Các bảng mới thuộc `hop_dong`, cùng tham chiếu `chung.cong_ty(id)`. Các khóa ngoại dùng [RESTRICT của PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK) khi xóa hoặc đổi khóa. Các cột đều bắt buộc trừ khi ghi NULL. Mốc thời gian là `timestamptz(3)`, hiển thị theo giờ Việt Nam.

<a id="cau-hinh"></a>

## 2. cau_hinh_han_hop_dong

| Cột | Kiểu | Giá trị đầu tiên hoặc ý nghĩa |
| --- | --- | --- |
| `id`, `company_id` | integer | ID phiên bản cấu hình và công ty |
| `so_ngay_tung_buoc` | jsonb | Bản mới có [12 mã bước](../src/lib/contract-deadlines.ts), mỗi giá trị là số nguyên 1–32767 |
| `tai_khoan_tao_id` | integer | Người lưu |
| `created_at` | mốc thời gian | Thời điểm lưu |

[Migration bản quét](../prisma/migrations/20261230173000_pc01_han_kiem_tra_ban_quet/migration.sql) cho phép thêm `CHO_LUU_TRU`. Bản cũ 11 bước giữ nguyên, khi đọc bổ sung mặc định 2 ngày. Khi lưu mới, ERP kiểm tra đủ cả 12 giá trị.

Mỗi bản lưu chứa toàn bộ thời lượng của một công ty. Một lần đọc lấy đủ các bước. [Ràng buộc kiểu số](../prisma/migrations/20261222042256_pc01_han_kieu_so/migration.sql) kiểm tra từng giá trị ở chế độ strict để JSONPath không tự coi mảng một phần tử là số. Khi thêm bước mới cần cập nhật cả danh mục, kiểm tra JSONB và cách đọc cấu hình cũ.

- `UNIQUE (id, company_id)`. FK `(tai_khoan_tao_id, company_id) → chung.tai_khoan(id, company_id)`. Chỉ mục `(company_id, id DESC)` để lấy bản mới nhất trong công ty.
- Khi chưa lưu, ERP áp dụng mặc định cho lượt mới. Khi sửa, [Server Action](../src/actions/contract-deadlines.ts) khóa dòng công ty, kiểm tra lại quyền và phiên bản, chỉ ghi thêm bản mới và nhật ký khi thay đổi. Nếu có người lưu trước, giữ ô đang sửa để đối chiếu.
- Các phiếu đồng duyệt dùng chung phiên bản cấu hình. Từng cấp thẩm định lại đọc cấu hình tại lúc nhận việc. Chỉnh thời lượng chỉ ảnh hưởng bước mở sau, kể cả bước kế tiếp của hợp đồng cũ.

<a id="han"></a>

## 3. han_xu_ly_hop_dong

| Cột | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id`, `company_id` | integer | ID hạn và công ty |
| `hop_dong_id`, `phien_ban_id`, `dot_xu_ly` | integer | Hồ sơ, phiên bản tài liệu và đợt xử lý |
| `buoc`, `nhanh` | varchar(32) | Mã bước hiện có và mã vai trò phụ trách. Đồng duyệt dùng `CHUNG`. Lượt kiểm tra dùng `BAN_QUET_<id tệp>` |
| `cau_hinh_han_id` | integer NULL | Phiên bản lúc bàn giao, trống nếu dùng mặc định trước lần lưu đầu |
| `so_ngay` | smallint | Số ngày thực tế đã áp dụng |
| `thu_bay_ca_ngay` | boolean | Thứ Bảy tính cả ngày hay chỉ buổi sáng |
| `bat_dau_luc` | mốc thời gian | Lúc bàn giao hoặc lúc nhập bản quét |
| `den_han_luc` | mốc thời gian | Thời hạn đã tính |
| `nhac_luc` | mốc thời gian NULL | Mốc nhắc sớm nếu nằm sau lúc giao và trước hạn |
| `ket_thuc_luc` | mốc thời gian NULL | Đóng khi kết thúc bước, nhánh hoặc trả sửa |
| `created_at`, `updated_at` | mốc thời gian | Tạo và cập nhật theo quy ước dự án |

- FK `(phien_ban_id, hop_dong_id, company_id) → phien_ban_hop_dong(id, hop_dong_id, company_id)` và `(cau_hinh_han_id, company_id) → cau_hinh_han_hop_dong(id, company_id)`.
- `UNIQUE (company_id, hop_dong_id, phien_ban_id, dot_xu_ly, buoc, nhanh)` tránh mở hai hạn cho một nhánh. Khóa duy nhất `(id, company_id, hop_dong_id, phien_ban_id, dot_xu_ly, buoc)` phục vụ FK ở mục 4. Kiểm tra đợt và số ngày dương, hạn sau lúc giao và mốc kết thúc không trước lúc giao.
- [Đơn vị áp dụng](../src/lib/contract-deadlines-server.ts) lấy theo cây phòng của quản lý nhận việc hoặc đơn vị lập khi đồng duyệt. Nhánh `QLDA_NDV` gồm cả đơn vị con. Cấp Ban QLDA dùng cả thứ Bảy, các cấp chuyên môn khác dùng lịch văn phòng.

<a id="luot"></a>

## 4. luot_xu_ly_hop_dong

Thêm **`han_xu_ly_id integer NULL`** với mặc định `NULL`. FK `(han_xu_ly_id, company_id, hop_dong_id, phien_ban_id, dot_xu_ly, buoc)` tham chiếu khóa duy nhất tương ứng bắt đầu bằng `id` ở bảng hạn. Khóa ghép ngăn gắn nhầm hạn của phiên bản hay bước khác. Thêm chỉ mục `(han_xu_ly_id, tai_khoan_nhan_id)` trên bảng lượt.

| Tình huống | Liên kết và thời điểm đóng |
| --- | --- |
| Lượt cũ, tự duyệt hoặc ngoài phạm vi | Để trống, không tính bù. Giao lại lượt cũ vẫn để trống |
| Duyệt tuần tự | Mỗi cấp mở một hạn từ lúc thực nhận. Đóng hạn cấp trước trong cùng giao dịch |
| Thẩm định lại cả hai bên | Chỉ mở hạn Pháp chế khi gửi. Kế toán trưởng bắt đầu tính hạn khi Pháp chế đồng ý. Trưởng phòng Kế toán bắt đầu tính hạn khi Kế toán trưởng đồng ý. |
| Giao lại hoặc thu hồi Pháp chế | Lượt thay thế dùng cùng ID hạn. Giữ lịch và mốc ban đầu |
| Đồng duyệt | Các phiếu cần xử lý dùng chung ID hạn. Đóng hạn khi không còn phiếu chờ |
| Kiểm tra bản quét | [Nhập tệp](../src/actions/contract-archive.ts) mở một hạn chung cho các lượt lưu trữ từ `created_at` của tệp. Chuyển bước sau đối chiếu giữ ID hạn và lịch nhắc. Thay tệp đóng hạn cũ và mở hạn theo cấu hình lúc nhập. Không gắn hạn cho lượt nhập thay. |
| Trả sửa, trình lại | Đóng các hạn còn mở của đợt cũ. Đợt mới có ID hạn mới kể cả khi tài liệu giữ nguyên |

Ghi hạn, lượt, trạng thái và lịch sử trong cùng giao dịch tại [đường mở lượt](../src/lib/contract-turns.ts) và [các nhánh PC01](../src/actions/contract-review.ts). Khi giao lại, đóng lượt cũ và gắn lượt mới trước khi xác định còn người chờ. Khi đọc, [Bàn làm việc](../src/lib/dashboard-inbox.ts) lấy hạn gần nhất của chính người xem.

<a id="lan-nhac"></a>

## 5. lan_nhac_hop_dong

Bảng hạn có khóa duy nhất `(id, company_id)` và hai chỉ mục theo mốc nhắc và hạn đến cho các hạn đang mở.

| Cột | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id`, `company_id` | integer | ID lần nhắc và công ty |
| `han_xu_ly_id` | integer | Hạn được nhắc |
| `tai_khoan_nhan_id` | integer | Tài khoản nhận tin |
| `loai_nhac` | varchar(16) | `TRUOC_HAN` hoặc `QUA_HAN` |
| `created_at` | mốc thời gian | Lúc ghi vào chuông thành công, có thể muộn hơn mốc dự kiến |

- FK `(han_xu_ly_id, company_id) → han_xu_ly_hop_dong(id, company_id)` và `(tai_khoan_nhan_id, company_id) → chung.tai_khoan(id, company_id)`. Kiểm tra hai giá trị loại nhắc. Chỉ ghi thêm.
- **`UNIQUE (company_id, han_xu_ly_id, tai_khoan_nhan_id, loai_nhac)`**. Mỗi hạn có tối đa một mốc cho từng loại. Tra thời điểm dự kiến qua bảng hạn. Tách dấu đã nhắc khỏi chuông vì [tin xử lý có thể bị thay thế](../src/lib/contract-turns.ts). Đọc hoặc xóa tin không làm mất dấu.
- [Kế hoạch quản lý thông báo](plans/NOTIFICATION-MANAGEMENT-CHECKLIST.md#phat-nhac) mô tả cách chọn mốc, kiểm tra người nhận và ghi dấu cùng giao dịch với chuông.
- Giữ riêng [báo cáo đối chiếu](../prisma/migrations/20261220090000_pc01_thong_bao_doi_chieu/migration.sql) và cấu trúc `cong_viec.thong_bao_cong_viec`.

## 6. Cài đặt và cách kiểm tra

Tại **Cài đặt → Thông báo → Hợp đồng**, người có quyền **Cài đặt hạn xử lý hợp đồng** (`CONTRACT / MANAGE_DEADLINES / ALL`) có thể sửa từng thời lượng và xem thử trước khi lưu. Quyền này độc lập với quyền đọc, duyệt hồ sơ và được cấp tại /roles.

Ví dụ, khối văn phòng nhận thẩm định lúc 14:00 thứ Sáu thì hạn 2 ngày rơi vào 14:00 thứ Ba. Đổi thành 1 ngày thì hạn mới dự kiến là 14:00 thứ Hai. Xem thử không lưu hoặc gửi tin.

Xem [quy tắc PC01](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#chot-han-hd21) và [kế hoạch kiểm thử, triển khai](plans/NOTIFICATION-MANAGEMENT-CHECKLIST.md#nghiem-thu).
