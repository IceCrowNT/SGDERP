# Từ điển dữ liệu — PostgreSQL và Prisma Studio

## Phép năm

`chung.phep_nam_nhan_su` lưu các ngày nghỉ theo nhân sự và năm, dùng ngày vào làm từ `chung.nhan_su`. [Các cột và cách tính](plans/HR-ATTENDANCE-CHECKLIST.md#db-don-nghi).

## Hợp đồng PC01

Schema `hop_dong` có tám bảng, 126 cột, gồm [liên kết phụ lục phát sinh](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#liên-kết-cha-và-phụ-lục) và [cấu hình, hạn từng bước và các lần nhắc](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md). [Từ điển từng trường, khóa liên kết, trạng thái và sơ đồ](THIET-KE-HOP-DONG.md) · [Kế hoạch và kiểm chứng](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ).

## Kế toán

`ke_toan.sop_ke_toan` lưu phiên bản mẫu nghiệp vụ, danh mục chứng từ, cách phân công và ba liên kết theo loại. Khóa cùng công ty tách các bộ mẫu. Các trường và dữ liệu nguồn được mô tả trong [từ điển trường SOP Kế toán](plans/ACCOUNTING-REQUESTS-CHECKLIST.md#kt-sop).

### Danh mục nhà cung cấp

Một dòng trong `ke_toan.nha_cung_cap` tương ứng một nhà cung cấp của một công ty.

| Trường | Ý nghĩa |
| --- | --- |
| `id`, `company_id` | Khóa chính và công ty sở hữu. |
| `ten`, `dia_chi`, `ma_so_thue?`, `so_dien_thoai`, `email` | Tên bắt buộc, các thông tin liên hệ tùy chọn. Mã số thuế duy nhất trong công ty khi có giá trị. |
| `so_tk_1?`, `ngan_hang_1?`, `so_tk_2?`, `ngan_hang_2?`, `so_tk_3?`, `ngan_hang_3?` | Ba cặp chuỗi, mỗi cặp cùng có giá trị hoặc cùng trống. Số tài khoản giữ số 0 đầu. |
| `dang_su_dung`, `created_at`, `updated_at` | Trạng thái sử dụng, thời điểm tạo và sửa gần nhất. |

### Hồ sơ đề nghị thanh toán

Ba bảng sau thuộc schema `ke_toan`. Các FK của hồ sơ, người lập, người thêm tệp, phòng ban và SOP đối chiếu cả `company_id`. Dấu `?` biểu thị trường được để trống.

| Bảng và trường | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `de_nghi_ke_toan.id`, `company_id`, `tai_khoan_lap_id`, `department_id?` | int | ID phiếu, công ty, tài khoản lập, phòng ban khi lập. |
| `nha_cung_cap_id?` | int | FK nhà cung cấp cùng công ty. Phiếu giữ tên thụ hưởng, số tài khoản và ngân hàng đã chọn. |
| `sop_id?` | int | Tham chiếu tùy chọn tới phiên bản SOP thanh toán đang phát hành lúc chọn. Hồ sơ giữ ID này sau khi phiên bản ngừng sử dụng. |
| `ma`, `ma_yeu_cau` | varchar(40), uuid | Mã phiếu do DB cấp dạng DNTT-1. UUID chống tạo lặp theo công ty và tài khoản. |
| `ten_cong_ty`, `ten_nguoi_lap`, `ten_phong_ban?` | varchar(255) | Tên lưu tại thời điểm lập để in lại. |
| `ngay_de_nghi`, `han_thanh_toan?`, `du_an?` | date, date, varchar(255) | Ngày đề nghị, hạn do hệ thống tính khi Tổng Giám đốc duyệt và dự án tùy chọn. |
| `do_uu_tien` | varchar(16) | THONG_THUONG (mặc định), GAP hoặc KHAN_CAP, tương ứng 7, 5 hoặc 3 ngày lịch. |
| `noi_dung`, `ten_ben_thu_huong?` | text, varchar(255) | Lý do thanh toán và người/đơn vị nhận tiền. |
| `phuong_thuc_de_nghi?`, `so_tk_thu_huong?`, `ngan_hang_thu_huong?` | varchar(20), varchar(100), varchar(255) | Hình thức TIEN_MAT hoặc CHUYEN_KHOAN và thông tin ngân hàng. Số tài khoản giữ số 0 ở đầu. |
| `trang_thai`, `phien_ban_ghi`, `lan_trinh`, `gui_luc?` | varchar(20), int, int, timestamptz | Nháp NHAP có lượt trình 0. Khi trình ghi thời điểm, tăng lượt và chuyển đến trưởng phòng. CHO_KIEM_TRA dành cho hồ sơ cũ. Phiên bản ghi kiểm soát thao tác đồng thời. |
| `created_at`, `updated_at` | timestamptz | Thời điểm tạo và cập nhật phiếu. |
| `dong_chi_phi_de_nghi.id`, `company_id`, `de_nghi_id`, `thu_tu` | int | Dòng chi phí thuộc phiếu. Thứ tự bắt đầu từ 1 và duy nhất trong phiếu. |
| `noi_dung`, `so_chung_tu?`, `ngay_chung_tu?`, `so_tien_ke_khai` | text, varchar(150), date, numeric(18,0) | Diễn giải, số và ngày chứng từ, số VND nguyên không âm. Cộng các dòng để đối chiếu với số tiền người lập nhập. |
| `created_at`, `updated_at` | timestamptz | Thời điểm tạo và cập nhật dòng. |
| `tep_de_nghi_ke_toan.id`, `company_id`, `de_nghi_id`, `tai_khoan_tao_id` | int | Đính kèm cho cả bộ hồ sơ, ghi người thêm tệp. |
| `ma_yeu_cau`, `khoa_luu_tru` | uuid | Chống thêm lặp cùng yêu cầu vào phiếu. Khóa lưu trữ định danh tệp riêng ngoài DB. |
| `ten_tep_goc`, `loai_mime`, `kich_thuoc`, `sha256`, `created_at` | varchar(255), varchar(120), int, char(64), timestamptz | Tên, loại, số byte, hàm băm và thời điểm thêm tệp. |
| `de_nghi_ke_toan.so_tien_de_nghi?, phieu_de_xuat_id?` | numeric(18,0), int | Số tiền chính, FK đề xuất cùng công ty. |
| `dong_chi_phi_de_nghi.so_luong?, don_gia?` | varchar(60) | Số lượng và đơn giá trình bày theo hóa đơn. |

Lượt duyệt và nguồn thông báo theo từng hồ sơ được mô tả trong [từ điển ĐNTT](plans/ACCOUNTING-REQUESTS-CHECKLIST.md#dữ-liệu-rà-soát-và-xét-duyệt-đntt).

## Thư viện tài liệu

`chung.tai_lieu` lưu metadata. `chung.khu_vuc_tai_lieu` xác định phạm vi, `chung.thu_muc_tai_lieu` lưu cây thư mục, `chung.phien_ban_tai_lieu` lưu các bản chỉnh sửa Office. `nguoi_tao_id` và `nguoi_xoa_id` liên kết tài khoản cùng công ty. `khoa_luu_tru` định danh tệp riêng, `ma_yeu_cau` chống gửi lặp, `deleted_at` đánh dấu gỡ. [Thiết kế và ràng buộc](plans/DOCUMENT-MANAGEMENT-CHECKLIST.md#b2-thiết-kế-db-cần-giữ).

## Nhóm bảng theo namespace — 25/11/2026

Đã chuyển 34 bảng vào 9 schema PostgreSQL; giữ nguyên tên model/bảng/cột, dữ liệu và FK. Danh sách nhóm, cách truy vấn và kiểm chứng tại [plan namespace](plans/DATABASE-NAMESPACE-CHECKLIST.md). Các số lượng trong mục lịch sử bên dưới thuộc thời điểm cũ.

## Quy ước tên hiện hành — 06/11/2026

Prisma và PostgreSQL dùng cùng tên. Khóa chính là `id`; khóa ngoại phổ biến là `company_id`, `department_id`, `employee_id`, `account_id`, `role_id`, `permission_id`; thời gian kỹ thuật là `created_at`, `updated_at`. Quan hệ nghiệp vụ phức tạp dùng tiếng Việt không dấu kèm `_id`, như `mau_quy_trinh_id` và `nguoi_duoc_giao_id`. Tên bảng vẫn bằng tiếng Việt không dấu. Migration `20261106113000_quy_uoc_ten_lai` chỉ đổi tên cột, giữ nguyên dữ liệu và tên constraint/index lịch sử.

`dinh_danh_nguon` và `dinh_danh_cap_tren_nguon` là mã truy nguyên từ hệ thống ngoài, không phải khóa nội bộ, nên không đổi tên.

## Tài khoản cá nhân — 05/11/2026

Migration `20261105120000_khong_gian_ca_nhan` thêm `tai_khoan.bat_buoc_doi_mat_khau Boolean @default(false)`; chính sách cấp mới/reset hiện hành xem [plan cá nhân](plans/PROFILE-DASHBOARD-CHECKLIST.md#thiết-kế-db-cần-giữ). Thêm role DEFAULT cho từng công ty, không gán hàng loạt cho tài khoản cũ; trigger chặn cấp quyền nghiệp vụ vào DEFAULT. Profile tái sử dụng ảnh/liên hệ/địa chỉ trong `nhan_su`. Vẫn **14 bảng**, không tạo bảng profile/dashboard. Tên đăng nhập unique toàn hệ thống; khóa cấp tên không đổi ID hoặc mã nhân sự. Chi tiết tại [thiết kế](THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md).

## Workflow — 05/11/2026

Hiện có **14 bảng nghiệp vụ**. Migration thêm 5 bảng workflow và unique `(id, company_id)` trên `tai_khoan`. Giữ dữ liệu lõi; thêm 5 quyền WORKFLOW, không tự cấp cho vai trò. Bảng/cột và ý nghĩa đầy đủ tại [Thiết kế quy trình](THIET-KE-QUY-TRINH.md).

## Cập nhật quyền — 04/11/2026 (lịch sử)

Giữ nguyên tên bảng/cột Việt và 9 bảng. `vai_tro.ma_vai_tro` là mã ổn định, không tự cấp quyền. `quyen` có thêm ACCOUNTS MANAGE, ROLES VIEW/MANAGE, AUDIT VIEW. `la_vai_tro_chinh` chỉ là nhãn chính, tối đa một trên tài khoản; mọi role vẫn cộng quyền. Trigger chặn gán role khác công ty và chuyển công ty role/tài khoản. Quyền theo phòng chưa triển khai; ma trận hiện tại quản lý grant `pham_vi=ALL`, giữ grant cũ khác phạm vi để tra cứu. Không phát sinh mã nhân sự, tài khoản hay bảng mới trong đợt này.


Cập nhật 04/11/2026: **tên model và trường Prisma trùng tên bảng và cột PostgreSQL**. Quy ước tiếng Việt hoàn toàn ở thời điểm đó đã được quy ước lai ngày 06/11/2026 phía trên thay thế; Prisma Studio hiển thị trực tiếp tên hiện hành.

## Tài sản và vị trí — 11/11/2026

[Tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md) đã có `loai_tai_san`, `tai_san` và FK vị trí qua migration `20261111095809_tai_san_muc_1`. FK nullable `nhan_su.vi_tri_lam_viec_id` đã có từ migration `20261110160000_vi_tri_lam_viec_nhan_su`, cùng công ty/Restrict, không unique. Form HR và chi tiết vị trí cùng quản lý một liên kết; 3D HCNS chỉ đọc người ACTIVE theo quyền. Khi xóa vị trí qua ERP, action có đủ quyền/xác nhận tự bỏ gán nhân sự và audit nguyên tử trước khi xóa; FK Restrict vẫn giữ để chặn thao tác SQL làm mất liên kết. Vị trí còn tài sản thì chặn xóa/ngừng dùng; không tự gỡ thiết bị. Giao diện `/assets` đã có; dữ liệu thiết bị vận hành chưa nhập.

## Kết nối AI — 16/11/2026

Catalog có `AI / MANAGE_CONNECTIONS / ALL` qua migration `20261116150000_quyen_quan_tri_ai`, dùng RBAC hiện có; không thêm bảng/cột. Cấp/thu hồi tại `/roles`, quản lý kết nối tại `/settings/ai`; [plan cài đặt](plans/SYSTEM-SETTINGS-CHECKLIST.md) sở hữu đợt chuyển trang/quyền.

Migration `20261116110000_ket_noi_ai` thêm một bảng metadata `ket_noi_ai`: `id`, `company_id` FK công ty, `model_mac_dinh`, `tham_chieu_bi_mat`, `hau_to_khoa`, `phien_ban_khoa`, `dang_su_dung`, `created_at`, `updated_at`. Mở rộng `20261116190000_nhieu_ket_noi_ai` thêm `ten_ket_noi` (varchar100), `la_mac_dinh` (boolean), thay unique công ty bằng index và partial unique cho mặc định; cho phép nhiều key/công ty, giữ dữ liệu cũ. Khóa thật mã hóa tại kho file server, không lưu plaintext hoặc ciphertext trong DB. Kiểu/ràng buộc và vòng đời tại [thiết kế kết nối pilot](THIET-KE-QUAN-TRI-AI.md#kết-nối-pilot--16112026). Cá nhân hóa/chat được bổ sung ở migration phía dưới; hạn mức/usage bổ sung ở đợt 17/11 dưới đây.

Migration `20261116210000_cong_viec_ai` thêm bảng công việc theo tài khoản/công ty, snapshot JSONB có phiên bản, trạng thái duyệt/hủy/kết quả và unique mã yêu cầu chống trùng. FK kép bảo đảm chủ cùng công ty; CHECK trạng thái/kết quả/thời điểm duyệt. Thiết kế đầy đủ tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#bảng-công-việc-ai-và-duyệt-thực-hiện--16112026). Không lưu lời chat hoặc thay đổi hồ sơ nghiệp vụ khi tạo bảng chờ duyệt. CHECK loại công việc được mở rộng thêm `NHAP_VAT_TU` bằng migration `20261119110000_cong_viec_nhap_vat_tu`; hợp đồng snapshot/kết quả theo [ghi nhận hàng mua](plans/AI-ASSISTANT-CHECKLIST.md#ghi-nhận-hàng-vừa-mua--19112026), không thêm bảng/cột.

Migration `20261116220000_hoi_thoai_va_ca_nhan_hoa_ai` thêm hai bảng hội thoại/tin nhắn và cột `tai_khoan.huong_dan_ai_ca_nhan` Text nullable (CHECK tối đa 2.000 ký tự). FK chủ/hội thoại cùng công ty, chủ bất biến, unique mã lượt/vai trò và partial unique một lượt xử lý/hội thoại. Thiết kế/giới hạn tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#lịch-sử-bối-cảnh-chat-và-cá-nhân-hóa--triển-khai-16112026); chưa thêm log usage hoặc hạn mức.

## Danh mục hiện hành

| Chức năng / ý nghĩa | Tên chung PostgreSQL và Prisma Studio | Model Prisma trước đây |
| --- | --- | --- |
| Công ty | `cong_ty` | Company |
| Kế hoạch năm của phòng, trình và duyệt | `ke_hoach_nam` | — |
| Nhóm/việc trong kế hoạch và việc con thực hiện | `muc_ke_hoach` | `mau_quy_trinh_id` tham chiếu mẫu được chọn cho hạng mục. [Kế hoạch năm](plans/ANNUAL-PLANNING-CHECKLIST.md) |
| Phòng ban | `phong_ban` | Department |
| Vị trí & không gian dùng chung | `vi_tri` | — |
| Bố trí vật thể trên 3D | `vat_the_3d` | — |
| Liên kết phòng trên mô hình với vị trí | `lien_ket_phong_3d` | — |
| Loại thiết bị | `loai_tai_san` | — (thiết kế tài sản hiện hành) |
| Hồ sơ từng thiết bị | `tai_san` | — (thiết kế tài sản hiện hành) |
| Loại vật tư/phụ kiện | `loai_vat_tu` | — |
| Mặt hàng theo số lượng | `mat_hang_vat_tu` | — |
| Sổ nhập/cấp/thu hồi/đảo vật tư | `giao_dich_vat_tu` | — |
| Dòng vật tư lịch sử của hồ sơ trước khi tách Quy trình và Vật tư | `dong_vat_tu_quy_trinh` | — |
| Hồ sơ nhân sự | `nhan_su` | Employee |
| Tài khoản đăng nhập | `tai_khoan` | User |
| Vai trò | `vai_tro` | Role |
| Quyền thao tác | `quyen` | Permission |
| Quyền được cấp cho vai trò | `vai_tro_quyen` | RolePermission |
| Vai trò được gán cho tài khoản | `tai_khoan_vai_tro` | UserRole |
| Nhật ký hoạt động | `nhat_ky_hoat_dong` | AuditLog |
| Kết nối và model AI | `ket_noi_ai` | — |
| Kết nối/model theo tác vụ | `cau_hinh_tac_vu_ai` | — |
| Sổ gọi và chi phí AI | `nhat_ky_goi_ai` | — |
| Công việc/ticket hỗ trợ | `cong_viec_ho_tro` | [Thiết kế Công việc](plans/TASK-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ) |
| Sự kiện/lịch sử công việc chỉ ghi thêm | `lich_su_cong_viec` | — |
| Tệp mô tả/bằng chứng công việc | `tep_cong_viec` | Byte lưu private ngoài DB |
| Thông báo Công việc, Quy trình, Kế hoạch năm, ĐNTT và Hợp đồng theo tài khoản | `thong_bao_cong_viec` | Mỗi dòng tham chiếu một nguồn cùng công ty. |
| Công việc AI chờ duyệt và kết quả | `cong_viec_ai` | — |
| Hội thoại riêng theo tài khoản | `hoi_thoai_ai` | — |
| Tin nhắn, bối cảnh tham chiếu và trạng thái lượt | `tin_nhan_ai` | — |
| Tệp nguồn/kết quả riêng, chủ sở hữu và liên kết tin nhắn/hội thoại AI | `tep_dinh_kem_ai` | [Thiết kế DB tệp AI](plans/AI-ASSISTANT-CHECKLIST.md#đính-kèm-và-phân-tích-tệp--18112026) |
| Mẫu và phiên bản quy trình | `mau_quy_trinh` | `phong_chu_quan_id` tham chiếu phòng quản lý phiên bản mẫu, có thể để trống. [Quy trình](plans/WORKFLOW-CHECKLIST.md) |
| Bước trong mẫu | `buoc_mau_quy_trinh` | — |
| Hồ sơ/yêu cầu chạy quy trình | `ho_so_quy_trinh` | `du_lieu_khoi_tao` (JSONB nullable) lưu câu trả lời của phiếu khởi tạo |
| Bước xử lý của từng hồ sơ | `buoc_xu_ly_quy_trinh` | `nhanh_song_song_id` là FK tùy chọn. `du_lieu_nhap` (JSONB nullable) lưu bản đang làm của bước. [Câu trả lời từng lượt](plans/WORKFLOW-CHECKLIST.md#lưu-câu-trả-lời-của-biểu-mẫu-động) |
| Lượt tách/hợp nhánh song song | `luot_song_song` | Cặp node trong sơ đồ bất biến, FK hồ sơ/công ty |
| Nhánh bắt buộc của một lượt | `nhanh_song_song` | Unique lượt/đường ra, thời điểm đến hợp; [thiết kế](plans/WORKFLOW-CHECKLIST.md#thiết-kế-db-cần-giữ) |
| Lịch sử xử lý | `lich_su_quy_trinh` | — |
| Tài liệu đính kèm hồ sơ | `tep_quy_trinh` | Nguồn tệp thuộc đúng công ty và hồ sơ, ghi tài khoản thêm cùng bước và thời điểm. [Thiết kế lưu tệp](plans/WORKFLOW-DOCUMENT-QR-CHECKLIST.md#b3-thiết-kế-db-cần-giữ) |

Danh mục bảng nghiệp vụ ở trên không gồm bảng hệ thống `_prisma_migrations`. Nhân sự là người thật; tài khoản dùng để đăng nhập. Một người có 0..N tài khoản; vai trò gắn từng tài khoản. Chức vụ text không cấp quyền và không xác định người phụ trách phòng. Cột `phong_ban.nguoi_phu_trach_id` và `nhan_su.quan_ly_truc_tiep_id` là hai quan hệ riêng; workflow đã có bản thử nghiệm theo [plan workflow](plans/WORKFLOW-CHECKLIST.md).

Các giá trị enum `ACTIVE / LEFT / UNKNOWN`, mã quyền `HR / VIEW / MANAGE`, constraint/index/sequence lịch sử và JSON nhật ký cũ được giữ nguyên. Đây không phải tên bảng/cột. Relation field của Prisma là liên kết, không tạo cột PostgreSQL; tên liên kết cũng dùng tiếng Việt.

Ví dụ truy vấn hiện hành:

```ts
await db.nhan_su.findMany({
  where: { company_id: session.companyId },
  select: { id: true, ma_nhan_su: true, ho_ten: true },
});
```

Form/session là hợp đồng ứng dụng riêng, có thể giữ tên như fullName/companyId; Server Action chuyển tường minh sang trường DB. Không tạo model hoặc lớp Prisma alias tiếng Anh song song. Nhãn người dùng trên ERP vẫn là tiếng Việt có dấu.

## `loai_tai_san` và `tai_san` — Thiết bị

Hai bảng có `id`, `company_id`, `created_at`, `updated_at`. Mã unique trong công ty; FK nghiệp vụ kép cùng công ty/Restrict. Enum và ràng buộc vận hành do [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ) quản lý.

| Bảng | Cột nghiệp vụ | Kiểu / ý nghĩa |
| --- | --- | --- |
| `loai_tai_san` | `ma_loai` | String(50), mã loại bất biến |
| | `ten_loai` | String(255), tên bắt buộc |
| | `mo_ta` | Text?, mô tả |
| | `dang_su_dung` | Boolean, cho phép chọn mới |
| `tai_san` | `ma_tai_san` | String(50), mã TS tự cấp/bất biến |
| | `ten_tai_san` | String(255), tên bắt buộc |
| | `loai_tai_san_id` | Int, FK loại bắt buộc |
| | `phong_quan_ly_id` | Int?, FK phòng quản lý |
| | `nguoi_su_dung_id` | Int?, FK nhân sự dùng thiết bị |
| | `vi_tri_id` | Int?, FK vị trí vật lý |
| | `tinh_trang` | Enum `TinhTrangTaiSan`, mặc định `CHUA_XAC_NHAN` |
| | `hinh_thuc_su_dung` | Enum `HinhThucSuDungTaiSan`, mặc định `CHUA_XAC_DINH` |
| | `so_serial`, `hang_model` | String(255)?, serial không unique |
| | `ghi_chu` | Text?, ghi chú vận hành |
| | `ngay_mua` | Date?, ngày mua đã xác minh |
| | `gia_mua` | Decimal(18,0)?, giá mua VND không âm; truyền qua ứng dụng bằng chuỗi nguyên |
| | `thoi_gian_khau_hao_thang` | Int?, số tháng 1–1200 để tham khảo quản lý |
| | `han_bao_hanh` | Date?, ngày hết bảo hành, không trước ngày mua khi cùng có giá trị |
| `loai_tai_san` | `khau_hao_mac_dinh_thang` | Int?, thời gian tham khảo 1–1200 tháng, chỉ áp dụng vào hồ sơ khi người dùng chọn |

Quan hệ Prisma của thiết bị: `cong_ty`, `loai_tai_san`, `phong_quan_ly`, `nguoi_su_dung`, `vi_tri`; các bảng đích có `danh_sach_tai_san`. Công ty có thêm `danh_sach_loai_tai_san`. Audit tra bằng `company_id`, `ASSETS` và `tai_san:<id>` hoặc `loai_tai_san:<id>`, không tạo bảng lịch sử riêng.

## `vi_tri` — Vị trí & không gian

| Cột PostgreSQL = trường Prisma | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id` | Int | Khóa chính tự tăng |
| `company_id` | Int | Công ty sở hữu |
| `ma_vi_tri` | String | Mã VT tự cấp, bất biến |
| `ten_vi_tri` | String | Tên vị trí |
| `loai_vi_tri` | String | Tòa nhà, tầng, phòng, khu vực, chỗ ngồi, điểm đặt thiết bị; DB check giới hạn giá trị |
| `parent_id` | Int? | Cha cùng bảng/công ty; null là vị trí gốc |
| `mo_ta` | String? | Hướng dẫn tìm/mô tả |
| `dang_su_dung` | Boolean | Cho phép bố trí mới |
| `created_at`, `updated_at` | DateTime | Thời gian tạo/cập nhật |

Quan hệ Prisma: `cong_ty`, `vi_tri_cha`, `danh_sach_vi_tri_con`, `danh_sach_nhan_su` (không phải cột). Ràng buộc và vòng đời tại [plan vị trí](plans/LOCATION-MANAGEMENT-CHECKLIST.md). Migration `20261110100000_vi_tri_khong_gian` thêm bảng và quyền LOCATIONS, không cấp grant hoặc gán chỗ ngồi.

## `lien_ket_phong_3d` — Liên kết phòng với mô hình

| Cột PostgreSQL = trường Prisma | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id`, `company_id` | Int | Khóa tự tăng, công ty sở hữu |
| `khoa_phong` | String(80) | Khóa vùng phòng trong hình học; không phải mã phòng ban |
| `vi_tri_id` | Int | Phòng vật lý trong danh mục vị trí, FK kép cùng công ty |
| `created_at`, `updated_at` | DateTime | Thời điểm tạo/cập nhật |

Quan hệ Prisma: `cong_ty`, `vi_tri`; quan hệ ngược `cong_ty.danh_sach_lien_ket_phong_3d` và `vi_tri.lien_ket_phong_3d`. Unique `(company_id, khoa_phong)` và `(vi_tri_id, company_id)`. Vòng đời, nguồn cấu hình cũ và giới hạn tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md#quy-ước-dùng-chung-cho-các-phòng--2011).

## `vat_the_3d` — Bố trí vị trí trên mô hình

Migration `20261112160000_vi_tri_bo_sung_3d` bổ sung một bảng, giữ 17 bảng cũ. Thiết kế/ràng buộc nghiệp vụ do [plan 3D](plans/OFFICE-3D-CHECKLIST.md#thử-nghiệm-thêm-vị-trí-trên-mô-hình) quản lý.

| Cột | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id`, `company_id` | Int | Khóa kỹ thuật, công ty |
| `vi_tri_id` | Int | FK kép cùng công ty, unique `(vi_tri_id, company_id)`; mỗi vị trí tối đa một hình |
| `phong_id` | Int | FK kép tới cha chứa hình: phòng/khu vực; có thể là tầng cho vị trí trực tiếp như Lễ tân |
| `loai_vat_the` | String | `BAN` hoặc `DIEM` |
| `mau_hien_thi` | String(20) | Mặc định `MAC_DINH`; `QUAY_LE_TAN` và `BAN_TONG_GIAM_DOC` chỉ cho `BAN`, CHECK tại DB |
| `mau_ghe` | String(10), nullable | Ghế xám (`XAM`) hoặc hồng (`HONG`) chỉ dùng cho bàn tiêu chuẩn. NULL khi không có ghế |
| `toa_do_x`, `toa_do_z` | Float | Tọa độ tương đối trong phòng, giới hạn hữu hạn |
| `goc_xoay` | Int | Góc 0/90/180/270 độ |
| `chieu_rong`, `chieu_sau` | Float | Kích thước hình (m), CHECK 0,1–10; mặc định bàn 1,6 × 0,8 |
| `khoa_cu` | String? | Khóa tương thích link chọn vị trí cũ; unique cùng `company_id`, không phải mã nghiệp vụ |
| `created_at`, `updated_at` | DateTime | Thời điểm và phiên bản bố trí |

Quan hệ Prisma: `cong_ty`, `vi_tri`, `phong`. Xóa vị trí hợp lệ cascade hình phụ thuộc; FK phòng Restrict. Không đổi liên kết tài sản/nhân sự khi chỉnh bố trí. `vi_tri` có quan hệ `vat_the_3d` và `danh_sach_vat_the_3d`; không thêm cột tọa độ vào danh mục vị trí.

## `cong_ty` — Công ty

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `ten_cong_ty` | String | Không NULL |
| `ma_so_thue` | String | Có thể trống |
| `dia_chi` | String | Có thể trống |
| `dang_hoat_dong` | Boolean | Không NULL · Có mặc định |
| `created_at` | DateTime | Không NULL · Có mặc định |
| `updated_at` | DateTime | Không NULL |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `danh_sach_tai_khoan` | `tai_khoan` | Danh sách |
| `danh_sach_nhan_su` | `nhan_su` | Danh sách |
| `danh_sach_phong_ban` | `phong_ban` | Danh sách |
| `danh_sach_vai_tro` | `vai_tro` | Danh sách |
| `danh_sach_nhat_ky` | `nhat_ky_hoat_dong` | Danh sách |

## `phong_ban` — Phòng ban

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `ma_phong_ban` | String | Không NULL |
| `ten_phong_ban` | String | Không NULL |
| `mo_ta` | String | Có thể trống |
| `he_thong_nguon` | String | Có thể trống |
| `dinh_danh_nguon` | String | Có thể trống |
| `dinh_danh_cap_tren_nguon` | String | Có thể trống |
| `ten_nguon` | String | Có thể trống |
| `duong_dan_nguon` | String | Có thể trống |
| `cap_nguon` | Int | Có thể trống |
| `ten_nguoi_giam_sat_nguon` | String | Có thể trống |
| `thoi_diem_chup_du_lieu_nguon` | DateTime | Có thể trống |
| `parent_id` | Int | Có thể trống |
| `nguoi_phu_trach_id` | Int | FK nhân sự cùng công ty; có thể trống, một người phụ trách nhiều phòng |
| `company_id` | Int | Không NULL |
| `created_at` | DateTime | Không NULL · Có mặc định |
| `updated_at` | DateTime | Không NULL |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `nguoi_phu_trach` | `nhan_su` | Một bản ghi hoặc trống |
| `phong_ban_cha` | `phong_ban` | Một bản ghi hoặc trống |
| `phong_ban_con` | `phong_ban` | Danh sách |
| `cong_ty` | `cong_ty` | Một bản ghi |
| `danh_sach_nhan_su` | `nhan_su` | Danh sách |

## `nhan_su` — Hồ sơ nhân sự

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `ma_nhan_su` | String | Không NULL · Có mặc định |
| `ho_ten` | String | Không NULL |
| `gioi_tinh` | String? (VarChar 3) | CHECK `NAM`/`NU`; NULL là chưa cập nhật, không tự suy từ dữ liệu khác. [Thiết kế HR](plans/HR-CHECKLIST.md#giới-tính-nhân-sự--09122026) |
| `chuc_vu` | String | Có thể trống |
| `thu_dien_tu` | String | Có thể trống |
| `so_dien_thoai` | String | Có thể trống |
| `ngay_sinh` | DateTime | Có thể trống |
| `ngay_vao_lam` | DateTime | Có thể trống |
| `duong_dan_anh_dai_dien` | String | Có thể trống |
| `dia_chi` | String | Có thể trống |
| `tinh_trang_lam_viec` | EmploymentStatus | Không NULL · Có mặc định |
| `he_thong_nguon` | String | Có thể trống |
| `dinh_danh_nguon` | String | Có thể trống |
| `thoi_diem_chup_du_lieu_nguon` | DateTime | Có thể trống |
| `tep_nguon_nhan_su_hr` | String | Có thể trống |
| `ngay_chot_nhan_su_hr` | DateTime | Có thể trống |
| `ghi_chu` | String | Có thể trống |
| `ghi_chu_nhan_su_hr` | String | Có thể trống |
| `company_id` | Int | Không NULL |
| `department_id` | Int | Có thể trống |
| `vi_tri_lam_viec_id` | Int | Có thể trống; FK vị trí chính cùng công ty, Restrict |
| `created_at` | DateTime | Không NULL · Có mặc định |
| `updated_at` | DateTime | Không NULL |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `cong_ty` | `cong_ty` | Một bản ghi |
| `phong_ban` | `phong_ban` | Một bản ghi hoặc trống |
| `vi_tri_lam_viec` | `vi_tri` | Một vị trí chính hoặc trống |
| `danh_sach_tai_khoan` | `tai_khoan` | Danh sách |
| `danh_sach_phong_phu_trach` | `phong_ban` | Các phòng người này phụ trách |

## `tai_khoan` — Tài khoản đăng nhập

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `ten_dang_nhap` | String | Không NULL |
| `mat_khau_bam` | String | Không NULL |
| `ten_hien_thi` | String | Không NULL |
| `cho_phep_dang_nhap` | Boolean | Không NULL · Có mặc định |
| `phien_ban_dang_nhap` | Int | Không NULL · Có mặc định |
| `bat_buoc_doi_mat_khau` | Boolean | Mặc định false; khi true, chặn nghiệp vụ tới khi đổi mật khẩu. Điều kiện bật cờ theo [plan cá nhân](plans/PROFILE-DASHBOARD-CHECKLIST.md#thiết-kế-db-cần-giữ) |
| `company_id` | Int | Không NULL |
| `employee_id` | Int | Có thể trống |
| `created_at` | DateTime | Không NULL · Có mặc định |
| `updated_at` | DateTime | Không NULL |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `cong_ty` | `cong_ty` | Một bản ghi |
| `nhan_su` | `nhan_su` | Một bản ghi hoặc trống |
| `danh_sach_vai_tro` | `tai_khoan_vai_tro` | Danh sách |
| `danh_sach_nhat_ky` | `nhat_ky_hoat_dong` | Danh sách |

## `vai_tro` — Vai trò

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `ma_vai_tro` | String | Không NULL |
| `ten_vai_tro` | String | Không NULL |
| `mo_ta` | String | Có thể trống |
| `la_vai_tro_he_thong` | Boolean | Không NULL · Có mặc định |
| `company_id` | Int | Không NULL |
| `created_at` | DateTime | Không NULL · Có mặc định |
| `updated_at` | DateTime | Không NULL |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `cong_ty` | `cong_ty` | Một bản ghi |
| `danh_sach_quyen` | `vai_tro_quyen` | Danh sách |
| `danh_sach_tai_khoan` | `tai_khoan_vai_tro` | Danh sách |

## `quyen` — Quyền thao tác

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `phan_he` | String | Không NULL |
| `hanh_dong` | String | Không NULL |
| `ten_quyen` | String | Không NULL |
| `mo_ta` | String | Có thể trống |
| `pham_vi` | String | Không NULL · Có mặc định |
| `created_at` | DateTime | Không NULL · Có mặc định |
| `updated_at` | DateTime | Không NULL |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `danh_sach_vai_tro` | `vai_tro_quyen` | Danh sách |

## `vai_tro_quyen` — Quyền được cấp cho vai trò

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `role_id` | Int | Không NULL |
| `permission_id` | Int | Không NULL |
| `thoi_diem_gan` | DateTime | Không NULL · Có mặc định |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `vai_tro` | `vai_tro` | Một bản ghi |
| `quyen` | `quyen` | Một bản ghi |

## `tai_khoan_vai_tro` — Vai trò được gán cho tài khoản

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `account_id` | Int | Không NULL |
| `role_id` | Int | Không NULL |
| `la_vai_tro_chinh` | Boolean | Không NULL · Có mặc định |
| `thoi_diem_gan` | DateTime | Không NULL · Có mặc định |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `tai_khoan` | `tai_khoan` | Một bản ghi |
| `vai_tro` | `vai_tro` | Một bản ghi |

## `nhat_ky_hoat_dong` — Nhật ký hoạt động

| Cột PostgreSQL = trường Prisma Studio | Kiểu Prisma | Yêu cầu |
| --- | --- | --- |
| `id` | Int | Khóa chính · Có mặc định |
| `account_id` | Int | Có thể trống |
| `ten_dang_nhap` | String | Không NULL |
| `ho_ten` | String | Không NULL |
| `hanh_dong` | String | Không NULL |
| `phan_he` | String | Không NULL |
| `doi_tuong_id` | String | Có thể trống |
| `ten_doi_tuong` | String | Có thể trống |
| `mo_ta` | String | Không NULL |
| `du_lieu_cu` | Json | Có thể trống |
| `du_lieu_moi` | Json | Có thể trống |
| `dia_chi_ip` | String | Có thể trống |
| `thong_tin_trinh_duyet` | String | Có thể trống |
| `company_id` | Int | Không NULL |
| `created_at` | DateTime | Không NULL · Có mặc định |

| Liên kết trong Prisma Studio (không phải cột vật lý) | Bảng đích | Quan hệ |
| --- | --- | --- |
| `tai_khoan` | `tai_khoan` | Một bản ghi hoặc trống |
| `cong_ty` | `cong_ty` | Một bản ghi |

## Quy tắc dữ liệu cần giữ

- `nhan_su.ma_nhan_su` tự cấp bởi `tao_ma_nhan_su()`, duy nhất trong công ty, không được sửa; FK dùng `id`. Không reset sequence để lấp số trống.
- `nhan_su.tinh_trang_lam_viec`: ACTIVE = đang làm, LEFT = nghỉ việc, UNKNOWN = chưa xác nhận; lưu riêng với `tai_khoan.cho_phep_dang_nhap`. Từ 04/11/2026, lưu LEFT qua ERP tự khóa tài khoản và thu hồi phiên, không tự mở lại khi ACTIVE. Sửa trực tiếp DB không chạy action/audit; session vẫn chặn nhân sự LEFT.
- Phòng ban và nhân sự quản lý độc lập trong ERP sau khởi tạo. Metadata nguồn chỉ giữ lịch sử, không khóa sửa/đồng bộ 1Office. `ghi_chu` là ghi chú vận hành; `ghi_chu_nhan_su_hr` là ghi chú nguồn.
- FK nhân sự–phòng ban và tài khoản–nhân sự dùng cặp định danh + công ty. Mọi truy vấn nghiệp vụ cần giới hạn công ty từ phiên đăng nhập.
- `tai_khoan_vai_tro` và `vai_tro_quyen` dùng khóa chính kép; mỗi cặp chỉ xuất hiện một lần. `la_vai_tro_chinh` không thay thế phép cộng quyền từ các vai trò.
- Schema tài sản cũ đã gỡ ngày 31/10/2026; không khôi phục bằng seed. Hai bảng tài sản mới được triển khai độc lập ngày 11/11/2026 theo plan tài sản.

## Lịch sử chuyển tên

- 22/10: migration `20261022090000_viet_hoa_ten_bang_va_cot` Việt hóa tên vật lý.
- 03/11: migration `20261103090000_thong_nhat_ten_nghiep_vu` thống nhất tên tài khoản/mã nhân sự và các cột nghiệp vụ; giữ nguyên dữ liệu.
- 03/11, theo yêu cầu tiếp theo: đổi cả model/field Prisma thành tên vật lý hiện hành, bao gồm quan hệ trong Studio. Không cần migration mới vì Prisma diff không có DDL. Không sửa migration lịch sử; chúng vẫn chứa tên của thời điểm áp dụng.

## Vật tư và phụ kiện — migration 17/11/2026

Mã nguồn đã bổ sung ba bảng qua `20261117090000_vat_tu_va_phu_kien`; trạng thái áp dụng/kiểm chứng theo [plan vật tư](plans/INVENTORY-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ).

| Bảng | Nội dung chính |
| --- | --- |
| `loai_vat_tu` | `ma_loai`, `ten_loai`, `hang_muc` (TIEU_HAO/PHU_KIEN), `mo_ta`, `dang_su_dung`; công ty và thời điểm |
| `mat_hang_vat_tu` | `ma_mat_hang` tự cấp VT, tên, FK loại/phòng quản lý, `don_vi_tinh`, `muc_ton_toi_thieu`, ghi chú/trạng thái; không lưu tồn |
| `giao_dich_vat_tu` | FK mặt hàng, loại/số lượng giao dịch, nơi xuất/nhập, vị trí sử dụng phụ kiện tùy chọn (`vi_tri_su_dung_id` trên lần cấp gốc), người/phòng nhận, lần cấp gốc/bản đảo, giá/lý do/ghi chú, UUID `request_id`, người ghi và thời điểm; không `updated_at` |

FK nghiệp vụ cùng công ty và Restrict; hai self-FK còn cùng mặt hàng. `ton_vat_tu`/`dang_cap_vat_tu` tính từ sổ; các trigger chặn sửa/xóa sổ, âm, thu hồi vượt, đảo sai, ngừng danh mục/nơi giữ còn tồn. Tồn mở đầu tiêu hao chung một lần/mặt hàng; phụ kiện riêng từng nơi giữ. Hai quyền mới chỉ được tạo trong catalog, không gán mặc định.

## Quản trị sử dụng AI — 17/11/2026

Migration `20261117120000_quan_tri_su_dung_ai` đã áp dụng local sau backup/khôi phục thử, giữ nguyên dữ liệu cũ theo [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#quản-trị-api-openai-mở-rộng--17112026).

| Bảng/cột | Kiểu và ý nghĩa |
| --- | --- |
| `tai_khoan.han_muc_ai_thang` | Decimal(18,6) nullable, USD/tháng: NULL không giới hạn, 0 chặn, dương áp trần; không tạo bảng hạn mức |
| `ket_noi_ai.han_muc_chi_phi_thang` | Cùng quy ước trên, chỉ áp lưu lượng qua ERP của kết nối này |
| `ket_noi_ai.cau_hinh_gia` | JSONB nullable, `{version:1,model,input,cached,output}`; giá USD/triệu token dạng chuỗi, cache <= input |
| `cau_hinh_tac_vu_ai` | `id`, `company_id`, `ma_tac_vu` (GENERAL/LOOKUP/DRAFT), `ket_noi_ai_id`/`model`/`cau_hinh_gia` nullable, timestamps; unique công ty/tác vụ; FK kết nối kép cùng công ty/Restrict |
| `nhat_ky_goi_ai` | `id`, `company_id`, `account_id`, `ket_noi_ai_id`, `ma_yeu_cau` UUID, `buoc`, `ma_tac_vu`, `model`, `phien_ban_khoa`, snapshot `cau_hinh_gia` nullable; FK tài khoản/kết nối kép cùng công ty/Restrict |
| Token/chi phí của sổ gọi | `token_dau_vao`, `token_cache`, `token_dau_ra` Int nullable; `chi_phi_uoc_tinh`, `du_phong` Decimal(18,6) nullable; NULL là chưa xác định, không phải 0 |
| Trạng thái của sổ gọi | `trang_thai`: DANG_GOI/HOAN_TAT/LOI/CHUA_RO/CHUA_GIA/DOI_SOAT; `ma_phan_hoi`, `http_status` nullable, `created_at`, `hoan_tat_at` nullable |

Sổ gọi unique công ty/tài khoản/mã lượt/bước; index công ty/tài khoản/thời gian và công ty/kết nối/thời gian. Kỳ được xác định từ created_at UTC theo ranh giới tháng Asia/Ho_Chi_Minh, không cần reset log hoặc cột số dư. CHECK giữ giá trị không âm và điều kiện trạng thái; không chứa secret/prompt/chat. Đối chiếu thủ công giữ token chưa biết là NULL và ghi audit cùng giao dịch.

### Vật tư IT và ticket — 18/11/2026

`20261118090000_ton_chung_tieu_hao` thay hàm/CHECK/trigger: tiêu hao mới không gắn vị trí, tồn chung vẫn tính cả lịch sử cũ; phụ kiện giữ nơi xuất/nhập. `20261118100000_vat_tu_ticket` thêm `dong_vat_tu_quy_trinh` (FK hồ sơ/mặt hàng/phòng cùng công ty, số lượng nguyên dương, timestamps, unique hồ sơ–mặt hàng–phòng) và `giao_dich_vat_tu.dong_vat_tu_id` nullable/unique. Trigger khóa dòng sau hoàn thành/đã xuất, bảo đảm giao dịch khớp dòng và hồ sơ COMPLETED. Trạng thái triển khai và kiểm chứng tại [plan vật tư](plans/INVENTORY-MANAGEMENT-CHECKLIST.md#thiết-kế-db-cần-giữ).
