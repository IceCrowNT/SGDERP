# Quản lý thông báo

Cập nhật **30/12/2026** · **Đã có mã nhắc Hợp đồng và bảng lưu lần nhắc trên máy phát triển. Cấu hình nguyên tắc và Web Push đang ở bước đề xuất.** Chuông, âm báo, cài đặt thời hạn và hạn theo lượt Hợp đồng đã có. [Quy tắc thông báo theo tài khoản](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) · [Quy tắc Hợp đồng](../../.agents/rules/CONTRACT-MANAGEMENT-RULES.md#luồng-pc01) · [Quy tắc cài đặt](../../.agents/rules/SYSTEM-SETTINGS-RULES.md)

[A. Nghiệp vụ](#nghiep-vu) · [Ví dụ thời điểm](#moc-nhac) · [Quyết định còn mở](#quyet-dinh) · [B. Kỹ thuật](#ky-thuat) · [Dữ liệu](#du-lieu) · [Thiết bị](#thiet-bi) · [Nghiệm thu](#nghiem-thu) · [Vận hành](#van-hanh)

<a id="nghiep-vu"></a>

## A. Đặc tả yêu cầu

### 1. Mục tiêu và thứ tự thực hiện

Người có việc nhận được tin đúng lúc, mở đúng hồ sơ và ngừng nhận nhắc khi hết trách nhiệm. Người quản trị biết quy tắc nào đang áp dụng, người dùng tự chọn cách nhận tin trên thiết bị. Bắt đầu bằng **Hợp đồng trên chuông ERP** để thử được kể cả khi chưa bật thông báo trình duyệt.

| Đợt | Kết quả người dùng nhận được | Điểm kết thúc |
| --- | --- | --- |
| 1 · Hợp đồng · [TB01–TB08](#nghiem-thu) | Cài đặt nhắc, xem thử giờ nhận tin, nhắc sớm và báo trễ trong chuông | Chạy được khi mọi người đóng ERP. Không nhắc trùng, nhắc sai hoặc mất tin giao việc |
| 2 · Thiết bị · [TB09–TB11](#nghiem-thu) | Bật thông báo hệ thống do máy chủ gửi qua trình duyệt (Web Push). Thử trước với Hợp đồng | Thử máy tính và điện thoại thật, gồm cả khi đóng tab và đổi tài khoản |
| 3 · Tự kiểm tra · [TB12](#nghiem-thu) | Nghe thử âm ERP mà không đổi trạng thái bật/tắt. Gửi thông báo thử đến thiết bị hiện tại | Phân biệt rõ âm trong ERP, quyền trình duyệt và kết quả gửi thử |
| Sau thử nghiệm | Mở rộng từng nguồn có nhu cầu | Chốt sự kiện, người nhận, điều kiện dừng và màn hình đích riêng cho từng nguồn |

- [x] PC01 · [Kiểm tra bản quét](CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01). Chuông mở đúng hồ sơ của Kế toán phụ trách. Cập nhật tin xử lý khi nhập tệp, có kết quả hoặc lỗi. Thay bản quét đổi mốc nhắc. Giữ riêng thông báo sai khác và giao nhập thay.

**Hiện trạng.** Chuông cạnh tài khoản có [bốn bộ lọc](#loc-chuong), số chưa đọc và đánh dấu đã đọc. Khi trang hiển thị, ERP kiểm tra khoảng 30 giây một lần và cập nhật khi quay lại. Nút loa phát thử khi bật. [Cài đặt thông báo](SYSTEM-SETTINGS-CHECKLIST.md#han-va-nhac-viec) đã có 12 ô, xem thử hạn và khung thông tin. Đã có [mã quét tự động mỗi phút](#phat-nhac) trên máy chủ. Cần kiểm chứng việc chạy liên tục ở môi trường sử dụng. Cấp quyền thông báo trong trình duyệt hiện chưa đủ để nhận tin từ ERP.

<a id="loc-chuong"></a>

#### Bộ lọc chuông · 23/12/2026 · TB13

| Bộ lọc | Tin được hiển thị |
| --- | --- |
| Tất cả | Toàn bộ thông báo của tài khoản theo phạm vi hiện có, kể cả tin kết quả và chỉ xem. Chỉ ở đây mới có nút đánh dấu tất cả đã đọc. |
| Việc mới | Việc còn đến lượt chưa thuộc hai nhóm hạn, kể cả việc không có hạn xử lý. Đọc tin không chuyển nhóm. |
| Sắp đến hạn | **Chỉ Hợp đồng**. Từ mốc nhắc đã lưu của lượt đến đúng thời điểm hết hạn. Nếu không có mốc nhắc thì giữ ở Việc mới khi còn hạn. |
| Quá hạn | Hợp đồng đã vượt hạn, phiếu giao việc còn chờ nhận, đang làm hoặc cần bổ sung đã trễ, việc kế hoạch còn trách nhiệm đã qua ngày hạn theo giờ Việt Nam. |

Mỗi việc đang chờ thuộc một trong ba nhóm. Hạn hoàn thành phiếu không phải hạn nghiệm thu. Hạn thanh toán không dùng để tính trễ cho người duyệt ĐNTT. Đổi bộ lọc trở về trang đầu. Chuyển nhóm khi làm mới chuông, không tạo thêm thông báo hoặc phát âm. Thời điểm gửi nhắc Hợp đồng vẫn theo [tác vụ hiện có](#phat-nhac).

### 2. Ai làm gì và ở đâu

| Người dùng | Tác vụ | Kết quả cần thấy |
| --- | --- | --- |
| Người quản trị hạn Hợp đồng | Cài đặt → Thông báo → Hợp đồng | Giữ 12 ô theo bước. Bên dưới là nguyên tắc của công ty dành cho Hợp đồng, xem thử cả lúc giao, nhắc và đến hạn trước khi lưu |
| Người đang xử lý | Mở chuông hoặc Bàn làm việc | Thấy bước cần làm, hạn ngày giờ và trạng thái. Chọn tin mở đúng hồ sơ theo quyền hiện tại |
| Người dùng trên từng thiết bị | Mở tùy chọn trong chuông | Âm báo ERP và thông báo trên thiết bị có hai điều khiển riêng. Có thể tắt từng kênh và xem cách khắc phục khi bị chặn |
| Người vận hành | Theo dõi tình trạng tác vụ và độ trễ | Phát hiện ngừng chạy, chạy bù hoặc tạm dừng gửi. Không cần đọc nội dung hợp đồng |

**Chuông chung đang dùng.** Tất cả phân hệ dùng mẫu **06 · Bật đôi** (1,64 giây). [Âm báo](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) mặc định bật cho tài khoản chưa có lựa chọn trên trình duyệt. Bấm biểu tượng loa trong chuông để tắt hoặc bật lại. [Chrome có thể yêu cầu thao tác trên trang](https://developer.chrome.com/blog/autoplay/#web-audio) trước khi cho phát âm.

**Đề xuất cho đợt 1.** Giữ nguyên tin giao việc. Thêm hai tùy chọn độc lập **Nhắc trước hạn** và **Báo quá hạn** trong thẻ Hợp đồng. Cho chỉnh giờ nhắc của hạn một ngày, mặc định 07:30. Với hạn dài hơn, bản đầu dùng mốc cố định trước một ngày làm việc. Cho xem thử khi tắt một hoặc cả hai tùy chọn. Lưu cấu hình chỉ tác động đến lượt mở sau đó, kể cả bước tiếp theo của hồ sơ cũ. Khi hai người cùng sửa, báo có bản mới và cho tải lại trước khi lưu.

**Ví dụ xem thử.** Chọn bước thẩm định 2 ngày, bàn giao thứ Hai lúc 14:00. Khi tắt **Nhắc trước hạn**, phần xem thử hiện “Nhắc trước hạn đã tắt”, giữ hạn 14:00 thứ Tư và dòng “Báo quá hạn nếu còn chờ sau 14:00 thứ Tư”. Bật lại thì hiện giờ nhắc 14:00 thứ Ba. Xem thử không gửi tin, không sửa hồ sơ.

Khung **Nguyên tắc thông báo** diễn giải các lựa chọn, nêu rõ thay đổi chỉ áp dụng cho lượt mới. Khi mở thử, phân biệt cấu hình đã lưu, thay đổi chưa lưu và trạng thái tạm dừng. Trên điện thoại đọc được mốc nhắc và tới được nút Lưu khi mở bàn phím. Đọc tin chỉ đổi trạng thái đã đọc.

<a id="moc-nhac"></a>

### 3. Mốc nhắc Hợp đồng

**Đã thống nhất cách tính theo ngày.** Hạn 1 ngày nhắc lúc **07:30 ngày đến hạn**. Hạn từ 2 ngày nhắc **trước 1 ngày làm việc, cùng giờ đến hạn**. Áp dụng [lịch của lượt khi giao](CONTRACT-MANAGEMENT-CHECKLIST.md#han-duyet-pc01) theo giờ Việt Nam. Bỏ Chủ nhật. Thứ Bảy tính cả ngày cho Ban QLDA, các đơn vị khác từ 07:30 đến hết 11:30. Chưa trừ lễ, Tết, nghỉ phép. Thời lượng trong ví dụ là giá trị được chọn khi bàn giao.

| Bàn giao | Đơn vị | Hạn | Nhắc sớm | Đến hạn |
| --- | --- | ---: | --- | --- |
| Thứ Hai 14:00 | Văn phòng | 1 ngày | Thứ Ba 07:30 | Thứ Ba 14:00 |
| Thứ Hai 14:00 | Văn phòng | 2 ngày | Thứ Ba 14:00 | Thứ Tư 14:00 |
| Thứ Sáu 14:00 | Văn phòng | 2 ngày | Thứ Hai 14:00 | Thứ Ba 14:00 |
| Thứ Sáu 14:00 | Ban QLDA | 2 ngày | Thứ Bảy 14:00 | Thứ Hai 14:00 |
| Thứ Sáu 09:00 | Văn phòng | 2 ngày | Thứ Bảy 09:00 | Thứ Hai 09:00 |
| Thứ Sáu 07:30 | Văn phòng | 1 ngày | Bỏ qua vì trùng hạn | Thứ Bảy 07:30 |

**Cách phát tin trong mã hiện có.** Chỉ nhắc sớm một lần khi mốc nằm sau lúc giao và trước hạn. Đúng 14:00:00 vẫn trong hạn nếu hạn là 14:00:00. Đến 14:00:01 đã trễ. Nếu vẫn còn chờ, báo trễ một lần ở lượt kiểm tra tiếp theo. Thời gian nhận trên máy có thể muộn hơn vì chu kỳ kiểm tra, mạng và thiết bị. Quá hạn vẫn được xử lý bình thường.

### 4. Người nhận và điều kiện dừng

| Tình huống | Cách xử lý đề xuất |
| --- | --- |
| Duyệt đích danh hoặc lượt nhóm | Chỉ nhắc tài khoản đang có quyền xử lý lượt. Nếu nhóm có nhiều người đủ quyền, mỗi người nhận một tin. Khi một người kết luận, đóng nhắc của cả nhóm |
| Giao lại, thu hồi Pháp chế | Giữ hạn gốc. Ngừng nhắc người cũ. Tin giao mới ghi hạn hoặc tình trạng trễ. Người nhận sau mốc không nhận lại mốc đã qua |
| Thẩm định lại | Đi tuần tự qua các cấp được chọn. Khi chọn cả hai, lần lượt Pháp chế → Kế toán trưởng → Trưởng phòng Kế toán. Chỉ cấp đang mở được nhắc |
| Đồng duyệt | Một hạn chung. Đã xong 3/4 thì chỉ nhắc người còn phiếu. Một người giữ hai phiếu nhận một tin cho cùng mốc, vẫn xử lý từng phiếu |
| Trả sửa, trình lại | Dừng nhắc của đợt cũ. Đợt mới có hạn mới ngay cả khi dùng lại bản tài liệu |
| Tự duyệt, lượt cũ thiếu hạn, báo cáo đối chiếu chỉ xem | Không tạo nhắc. Giữ thông báo nghiệp vụ hiện có |
| Người lập, cấp trên hoặc người chỉ có quyền đọc | Không tự nhận nhắc thay người xử lý. Mất quyền hoặc đổi chủ tài khoản thì dừng gửi và kiểm tra lại khi mở |

**Ví dụ tin.** “Sắp đến hạn · Thẩm định Pháp chế · Hạn 14:00 thứ Tư, 23/12” hoặc “Quá hạn · Chờ Trưởng phòng duyệt · Hạn 14:00 ngày 23/12”. Mỗi mốc đưa tin chờ lên đầu, đặt lại chưa đọc và giữ một dòng cho mỗi người trên một hợp đồng. Chấm đỏ biểu thị chưa đọc. Dùng chữ để phân biệt mức độ. Tin đã hết hiệu lực không dẫn vào thao tác cũ.

<a id="quyet-dinh"></a>

### 5. Phần cần quyết định trước từng đợt

| Khi nào | Khuyến nghị để duyệt | Lý do và đánh đổi |
| --- | --- | --- |
| Trước sửa DB đợt 1 | Duyệt [ba trường trên cấu hình](#du-lieu) cho hai công tắc và giờ nhắc. Đề nghị giữ cả hai loại nhắc đang có, giờ mặc định 07:30 | Giữ cách xử lý hiện tại cho công ty chưa chỉnh. Đổi cấu hình không phát lại tin hoặc sửa hạn của lượt cũ |
| Trước vận hành | Xác nhận máy chủ ERP chạy liên tục, phạm vi thử và đầu mối nhận cảnh báo | Dùng lại lịch quét sẵn có. Nếu máy chủ ngừng, có thể nhận tin muộn khi chạy lại |
| Trước đợt 2 | Xác nhận địa chỉ HTTPS, thiết bị thử, mức nội dung màn hình khóa, thời hạn lưu đăng ký và kết quả gửi | Ưu tiên tin chung, chỉ hiện chi tiết sau đăng nhập. Máy dùng chung cần ngừng nhận khi đổi tài khoản |
| Sau đợt 3 | Xem xét đơn vị giờ, khoảng nhắc tùy chỉnh, nhắc lặp hoặc báo cấp trên | Cần thống nhất cách tính ngoài giờ và người nhận. Chưa đưa vào bản đầu |

**Nguồn và phạm vi.** [Camunda](https://docs.camunda.io/docs/components/modeler/bpmn/user-tasks/#scheduling) hỗ trợ tách mốc theo dõi và hạn hoàn thành. Cách này cho phép thay giờ nhắc mà giữ hạn. Mốc 07:30, cuối tuần và đối tượng nhận thuộc nghiệp vụ Sao Đỏ. [Hướng dẫn Next.js](https://nextjs.org/docs/app/guides/progressive-web-apps) và [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) là căn cứ cho phần thiết bị. ERP cần kiểm thử trên thiết bị thực tế.

**Mở rộng và AI.** Giữ riêng [CV18 cho phiếu có hạn nhập tay](TASK-MANAGEMENT-CHECKLIST.md#nhắc-hạn-và-thông-báo-trên-điện-thoại). Công việc năm chỉ có tháng không suy ra một giờ quá hạn. Quy trình, Kế toán và Kế hoạch năm giữ cách gửi hiện hành. [Trợ lý đang tra cứu chuông](../../src/lib/ai-admin-extension-server.ts) hiện loại trừ tin Hợp đồng. Để sau, người dùng có thể yêu cầu tóm tắt việc sắp trễ từ tên bước, hạn và trạng thái của chính mình. Mở rộng sang PC01 cần duyệt phạm vi và bổ sung kiểm tra quyền theo [quy tắc AI](../../.agents/rules/AI-ASSISTANT-RULES.md). Phép tính và phát tin dùng quy tắc xác định.

<a id="ky-thuat"></a>

## B. Thiết kế kỹ thuật

### 1. Phân công và điểm tích hợp

| Phần | Điểm xuất phát | Công việc dự kiến |
| --- | --- | --- |
| Cài đặt công ty | [Biểu mẫu](../../src/components/settings/ContractDeadlineSettings.tsx), [Server Actions](../../src/actions/contract-deadlines.ts) | Dùng lại quyền `CONTRACT / MANAGE_DEADLINES / ALL` cùng công ty khi đọc và khi ghi. Kiểm tra phiên, kiểu dữ liệu, phiên bản, lưu lịch sử và nhật ký trong giao dịch. Không cấp quyền đọc hợp đồng kèm theo |
| Hợp đồng | [Tính hạn](../../src/lib/contract-deadlines.ts), [mở hạn](../../src/lib/contract-deadlines-server.ts), [lượt và chuông](../../src/lib/contract-turns.ts), [chuyển bước](../../src/actions/contract-review.ts) | Xác định mốc, cấp đang mở, người nhận, đóng hạn. Dùng cùng hàm tính cho xem thử và máy chủ |
| Đọc và hiển thị | [Phạm vi hồ sơ](../../src/lib/contract-access.ts), [quyền chuông](../../src/lib/notification-access.ts), [đọc tin](../../src/actions/notification.ts), [giao diện](../../src/components/layout/AccountNotifications.tsx) | Cùng điều kiện cho số đếm, danh sách, tin nổi và khi mở. Giữ riêng [báo cáo sai khác](../../src/lib/contract-notices.ts). Không mở rộng phạm vi chat |
| Máy chủ | [Khởi động cùng ERP](../../src/instrumentation.ts) và [quét hạn](../../src/lib/contract-reminders.ts) | Dùng lại tác vụ Node.js và giờ máy chủ. Kiểm tra đồng bộ đồng hồ giữa các máy. Nếu nơi triển khai thường tắt tiến trình thì cân nhắc gọi cùng hàm từ bộ lập lịch bên ngoài và tắt bộ đếm trong ERP |
| Thiết bị | [Âm và kiểm tra tin mới](../../src/components/layout/use-notification-alerts.ts) | Dùng Web Audio có sẵn. Thêm đăng ký nhận tin nền riêng theo thiết bị ở đợt 2 |

Tài khoản đăng nhập chỉ quản lý thiết bị của mình. Người nhận không cần quyền quản trị. Máy chủ lấy công ty và tài khoản từ phiên khi thao tác, từ quan hệ lượt đã lưu khi chạy nền. Không dùng tài khoản quản trị thay người nhận. Không có tải lên, xuất, chia sẻ hay đính kèm tệp trong phạm vi này.

<a id="du-lieu"></a>

### 2. Thiết kế DB cần giữ

**Hiện trạng.** Đối chiếu [schema Prisma](../../prisma/schema.prisma), [migration phát nhắc](../../prisma/migrations/20261222100200_pc01_nhac_han/migration.sql) và [thiết kế HĐ-21](../THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#lan-nhac). Migration này bổ sung mốc cho các hạn còn mở nếu hợp lệ. Đây là xử lý chuyển đổi đã có. Khi thêm tùy chọn quản trị, chỉ áp dụng cho lượt mở mới.

~~~mermaid
erDiagram
    cong_ty ||--o{ cau_hinh_han_hop_dong : "hiện có"
    cau_hinh_han_hop_dong |o--o{ han_xu_ly_hop_dong : "hiện có, có thể dùng mặc định"
    han_xu_ly_hop_dong |o--o{ luot_xu_ly_hop_dong : "hiện có, lượt có thể thiếu hạn"
    han_xu_ly_hop_dong ||--o{ lan_nhac_hop_dong : "hiện có"
    tai_khoan ||--o{ lan_nhac_hop_dong : "hiện có"
    tai_khoan ||--o{ thong_bao_cong_viec : "chuông hiện có"
    tai_khoan ||--o{ dang_ky_thong_bao : "đợt 2 dự kiến"
    dang_ky_thong_bao ||--o{ lan_gui_thong_bao : "đợt 2 dự kiến"
~~~

Sơ đồ rút gọn chỉ vẽ khóa ngoại. Mỗi dòng con tham chiếu đúng công ty. Liên hệ từ dấu nhắc đến chuông do giao dịch ghi đồng thời. Tin chờ có thể bị thay thế, dấu nhắc phải còn.

| Đối tượng | Thay đổi dự kiến | Lý do |
| --- | --- | --- |
| `cau_hinh_han_hop_dong` | **Đề xuất duy nhất về DB đợt 1.** Thêm `nhac_truoc_han`, `bao_qua_han` kiểu boolean, mặc định true và `gio_nhac_mot_ngay` kiểu time, mặc định 07:30. Cả ba bắt buộc, giờ chính xác đến phút | Lưu chính sách cùng phiên bản với 12 thời lượng. Giữ nguyên JSONB và cách nhắc khi chưa sửa |
| `han_xu_ly_hop_dong` | Dùng lại `nhac_luc` có thể trống, `den_han_luc` và `cau_hinh_han_id`. Nếu tắt nhắc sớm, ghi mốc trống. Đọc cờ báo trễ từ phiên bản cấu hình của hạn. Nếu chưa từng lưu, dùng mặc định gốc | Không cần nhân đôi cờ báo trễ. Giữ liên kết đúng công ty và phiên bản, tránh đọc nhầm thiết lập mới nhất |
| `lan_nhac_hop_dong` hiện có | [Cột và khóa ngoại](../THIET-KE-HAN-VA-NHAC-VIEC-HD21.md#lan-nhac). Duy nhất theo công ty, hạn, tài khoản, loại nhắc | Một bản ghi chứng minh đã ghi chuông. Đọc, thay thế tin hay thử lại không làm mất dấu |
| `cong_viec.thong_bao_cong_viec` | Giữ chỉ mục duy nhất riêng phần `hd_thong_bao_nguoi_nhan` cho tin chờ. Chỉ thay tin có `bao_cao_doi_chieu_id IS NULL` của đúng công ty, hồ sơ và người nhận | ID mới để bộ đọc tin nhận ra sự kiện. Khi hiển thị, xét hạn và mốc của lượt đang giữ, độc lập với trạng thái đọc. Tin giao sau khi trễ phải hiện hạn đã qua |

Giữ hai chỉ mục riêng phần trên mốc nhắc và hạn đến của các lượt mở. Khi sửa, tạo phiên bản cấu hình mới như hiện tại. Biểu mẫu cũ thiếu tùy chọn phải giữ giá trị đang có hoặc yêu cầu tải lại nếu phiên bản đã cũ. Thử kế hoạch truy vấn lọc báo trễ theo phiên bản trên bản sao trước khi cân nhắc thêm chỉ mục.

<a id="phat-nhac"></a>

### 3. Tính mốc, chạy nền và xử lý đồng thời

Quy trình dưới đây dùng lại [tác vụ hiện có](../../src/lib/contract-reminders.ts). Hai thay đổi đề xuất là áp dụng tùy chọn lúc mở hạn và kiểm tra cờ báo trễ cả khi chọn lô lẫn khi ghi tin.

1. **Khi mở hạn mới** đọc một phiên bản cấu hình. Nếu nhắc sớm được bật, hạn 1 ngày ghép ngày đến hạn với giờ cài đặt tại Việt Nam. Hạn dài hơn dùng cùng phép tính ngày hợp lệ với thời lượng giảm 1, cùng giờ bàn giao và cùng cờ thứ Bảy. Không trừ cố định 24 giờ. Bỏ mốc ngoài khoảng mở. Giao lại giữ ID hạn và các mốc.
2. **Mỗi phút** chọn theo lô có phân trang ổn định. Ưu tiên trễ khi `now > den_han_luc` và cho báo trễ. Nhắc sớm khi `nhac_luc <= now < den_han_luc`. Đúng hạn không phát loại nào. Chạy bù sau hạn chỉ xét trễ. Nhắc sớm yêu cầu giao trước mốc nhắc. Báo trễ áp dụng khi giao trước hoặc đúng hạn. Người nhận sau mốc nhận tình trạng qua tin giao.
3. **Mỗi hồ sơ một giao dịch ngắn.** Khóa hồ sơ trước khi xét lại lượt, giữ thứ tự khóa của PC01. Đọc lại giờ thực sau khi lấy khóa. Xác minh công ty, bản, đợt, bước, hạn mở, lượt `CHO_NHOM` hoặc `CHO_XU_LY`, tài khoản hoạt động, liên kết nhân sự và quyền hiện hành theo cùng điều kiện xử lý. Gộp các phiếu theo người và mốc. Nếu thao tác duyệt đã đóng lượt thì bỏ qua.
4. **Chống trùng.** [PostgreSQL ON CONFLICT DO NOTHING RETURNING](https://www.postgresql.org/docs/current/sql-insert.html#SQL-ON-CONFLICT) cho biết dấu nào vừa được tạo. Nếu vừa ghi được dấu, thay dòng tin chờ bằng tin chưa đọc có ID mới. Nếu lỗi ghi chuông thì hoàn tác cả dấu. Giữ tin báo cáo và các tin khác. Thử riêng trường hợp thao tác “đã đọc tất cả” theo ID cũ cùng lúc với nhắc mới.
5. **Khôi phục.** Có thể bỏ qua hồ sơ bận trong lượt quét bằng [SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE), quét lại ở vòng sau. Không dùng kết quả bỏ khóa làm danh sách nghiệp vụ. Xử lý tiếp hồ sơ còn lại nếu một hồ sơ lỗi, tránh lặp mãi trên lô đầu. Mất kết nối sau khi ghi thành công thì khóa duy nhất ngăn gửi lại.
6. **Khi mở tin** kiểm tra lại tài khoản và quyền tại đường dẫn hồ sơ. Nếu đã đổi bước, chỉ hiện trạng thái được phép xem. Nếu mất quyền, trả thông báo chung và làm mới chuông. Đã đọc không tắt mốc quá hạn. Khi không có trang hiển thị, tin vẫn lưu trong ERP.

<a id="thiet-bi"></a>

### 4. Web Push và âm báo

**Đợt 2 · Điều kiện kỹ thuật.** Web Push cần HTTPS khi triển khai, thành phần chạy nền trong trình duyệt (service worker), đăng ký riêng cho thiết bị và khóa gửi của máy chủ. [MDN Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) nêu địa chỉ đăng ký là dữ liệu bí mật. Giữ khóa riêng ngoài mã nguồn và nhật ký. Xác thực nguồn đăng ký và chỉ cho phép điểm gửi hợp lệ. Không lưu nội dung hợp đồng vào bộ nhớ đệm ngoại tuyến.

- Người dùng bấm **Nhận thông báo trên thiết bị này** mới xin quyền. Hiển thị riêng chưa hỗ trợ, cần thêm vào Màn hình chính trên iPhone/iPad từ 16.4, chưa cấp, bị chặn, đăng ký lỗi, đã bật và đã tắt. Chỉ báo thành công sau khi cả trình duyệt và máy chủ đã ghi nhận. [MDN Notifications](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API/Using_the_Notifications_API) · [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).
- Đề xuất `dang_ky_thong_bao` trong `cong_viec` lưu công ty, tài khoản, phiên bản đăng nhập, tên thiết bị, địa chỉ và khóa đăng ký được bảo vệ, lần xác thực gần nhất, hạn hiệu lực và mốc thu hồi. Một địa chỉ chỉ gắn một chủ đang hoạt động. Đổi tài khoản tạo đăng ký mới, vô hiệu hóa liên kết cũ. Tắt thiết bị, đăng xuất, khóa tài khoản hoặc thu hồi phiên phải ngừng gửi, kể cả lệnh đang chờ.
- Đề xuất `lan_gui_thong_bao` cùng schema lưu đăng ký theo công ty, ID tin nguồn, trạng thái, số lần thử, thời điểm thử lại, hạn gửi, thời hạn giữ quyền xử lý của tiến trình và mã lỗi rút gọn. Duy nhất theo đăng ký và ID tin. ID tin là tham chiếu tra cứu có thể hết hiệu lực, không tạo FK cản thay tin. Ghi lệnh trong cùng giao dịch ghi chuông. Chỉ gọi dịch vụ đẩy sau khi giao dịch thành công. Nếu tin bị thay, mất quyền, người nhận đã đọc hoặc mốc đã hết hiệu lực thì hủy lệnh.
- Lệnh đi từ chờ gửi sang đang gửi, sau đó ghi đã được dịch vụ nhận, chờ thử lại, đã hủy hoặc lỗi cuối cùng. Nếu tiến trình dừng giữa chừng, chỉ nhận lại lệnh khi hết thời gian giữ và tin còn hiệu lực. Tách lỗi tạm thời, giới hạn tốc độ, đăng ký hết hiệu lực và lỗi cấu hình. Thử lại có giãn cách, giới hạn theo hạn gửi. Thu hồi đăng ký vô hiệu. Phân biệt dịch vụ đã nhận với thiết bị đã hiển thị. Dùng thời gian tồn tại ngắn và nhóm tin cùng hồ sơ để giảm tin cũ. Tin đã rời máy chủ có thể đến muộn. [RFC 8030](https://www.rfc-editor.org/rfc/rfc8030.html).
- Màn hình khóa mặc định chỉ ghi “SDG ERP · Có việc cần xử lý”. Không gửi tên đối tác, giá trị, tài liệu hoặc đường dẫn chứa thông tin đăng nhập. Bấm tin mở ERP, đăng nhập nếu cần và kiểm tra lại nguồn. Khi có tab ERP đang hiển thị với đúng tài khoản, ưu tiên báo trong trang, phối hợp giữa các tab để tránh hai âm cho cùng một ID. Mất Web Push vẫn còn chuông.
- **Âm báo hiện tại.** Sau thao tác đầu tiên khi âm báo đang bật, trình duyệt tải và giải mã [tệp chuông](../../public/notification.wav) một lần để phát bằng Web Audio. Nguồn phối gồm *Dry pop up notification alert* và *Magic marimba* của [Mixkit](https://mixkit.co/free-sound-effects/notification/). Khi cần đổi âm, thay tệp WAV và kiểm tra lại thời lượng.
- **Đợt 3.** Nút **Nghe thử** dùng lại âm hiện có sau thao tác bấm, không đổi tùy chọn. **Gửi thử** chỉ đến đăng ký hiện tại, giới hạn tần suất, không tạo hồ sơ, tăng số chưa đọc hoặc ghi dấu nhắc thật. Tách thử khỏi hàng gửi nghiệp vụ. Âm ngoài ERP phụ thuộc thiết bị.

<a id="nghiem-thu"></a>

### 5. Checklist và tiêu chí nghiệm thu

**TB13 · [Bộ lọc chuông](#loc-chuong)**

- [x] [Máy chủ](../../src/lib/notification-access.ts) lọc theo quyền và mốc tại cùng một thời điểm trước khi [đếm, gộp và phân trang](../../src/actions/notification.ts). Dùng lại dữ liệu hiện có. Chat vẫn loại trừ PC01 và giữ bộ lọc việc đang chờ.
- [x] [Giao diện](../../src/components/layout/AccountNotifications.tsx) giữ nhóm nút với trạng thái chọn theo [hướng dẫn W3C](https://www.w3.org/WAI/ARIA/apg/patterns/button/). Xếp hai hàng trên màn hình hẹp, mỗi nút cao tối thiểu 40 px, thông báo danh sách trống theo từng nhóm.
- [x] [Kiểm thử HĐ-21](../../tests/integration/contracts-reminders.cjs) trên PostgreSQL riêng đạt 5 ca, gồm chuyển nhóm, đọc tin, giới hạn chat và kết thúc lượt. [Việc kế hoạch](../../tests/integration/annual-plan-notifications.test.cjs) giữ Việc mới đến hết ngày có hạn, chuyển sang Quá hạn từ 00:00 ngày tiếp theo.
- [x] [18 kiểm thử phiếu giao việc](../../outputs/notice-tabs/task-2.log) đạt trên PostgreSQL riêng. Đối chiếu khi hạn vừa qua 1 ms, việc đã đọc, việc ở trang sau, nhận và báo xong. Tổng ba nhóm việc bằng tổng việc đến lượt. Phiếu còn hạn và việc kế hoạch không vào Sắp đến hạn.
- [x] Chrome trên máy phát triển với tài khoản thử ở [320 px](../../outputs/notice-tabs/tabs-320-filter.png), [390 px](../../outputs/notice-tabs/tabs-390-filter.png) và [1280 px, giao diện tối](../../outputs/notice-tabs/tabs-1280-filter.png). Đã thử cả bốn bộ lọc, Enter, Space và Escape. [Không tràn ngang](../../outputs/notice-tabs/tabs.log). Chưa thử điện thoại thật.
- [x] [Kiểm thử chuông trên Chrome](../../outputs/notice-tabs/e2e-2.log) đạt sau khi biên dịch các trang thử, gồm mở đúng phiếu, quay lại danh sách, giữ hội thoại, đọc tin, âm báo và đổi tài khoản. TypeScript toàn dự án và ESLint các tệp sửa đạt. Đã dọn các DB thử riêng.

**Kết quả triển khai và rà soát**

- [x] Đã áp dụng mẫu 06 cho [âm báo chuông chung](../../src/components/layout/use-notification-alerts.ts) và giữ lựa chọn đã lưu. [Kiểm thử chuông](../../tests/e2e/support-task.spec.ts) đã đạt trên [Chrome với PostgreSQL riêng](../../outputs/bell-bat-doi/e2e.log), gồm trạng thái ban đầu, tắt, bật lại, hai tab và đổi tài khoản. Đã đối chiếu tệp phục vụ trên máy phát triển với mẫu 06 và [kiểm tra tải lại khi lỗi, dừng khi tắt loa, dùng lại âm đã tải](../../outputs/bell-bat-doi/recover.log). TypeScript và ESLint phần sửa đạt. [Chrome với tin Hợp đồng mô phỏng](../../outputs/bell-bat-doi/sound.log) ở 1.440 và 390 px đã xác nhận chỉ phát âm một lần cho tin mới, không reo với tin cũ hoặc khi tắt tiếng và mở đúng hợp đồng.

- [x] [9 ca trên PostgreSQL thử](../../outputs/bell-default/db.log) đạt với cấu hình hiện có, gồm chuyển lượt, dừng hồ sơ, quyền người nhận, nhắc trước hạn, báo trễ và chống trùng. Chưa nghiệm thu các tùy chọn quản trị đề xuất.
- [x] Liên kết với mục lục, quy tắc thông báo, Hợp đồng, Cài đặt và Công việc. Kiểm tra đường dẫn nội bộ, tiêu đề, cấu trúc bảng và mã TB01–TB12.

- [x] Đọc mã chuông, lịch PC01, phân quyền, cài đặt, khung thông tin, cơ chế âm và [thiết kế dữ liệu](../THIET-KE-HAN-VA-NHAC-VIEC-HD21.md). Đối chiếu chỉ đọc PostgreSQL local ngày 22/12/2026, có bảng hạn và chỉ mục tin chờ theo hồ sơ và tài khoản, đã có bảng lần nhắc và cột `nhac_luc`. Chưa có các công tắc đề xuất.
- [x] Xác định [các quy tắc thời gian](#moc-nhac), đối chiếu thẩm định lại tuần tự, các nguồn hiện có và giới hạn hiển thị khi trang ẩn. Đã tìm thấy [kiểm thử tích hợp](../../tests/integration/contracts-reminders.cjs) và [kiểm thử mốc](../../tests/unit/contract-deadlines.test.ts). Chưa chạy lại trong lượt lập kế hoạch.

**Thứ tự triển khai dự kiến.** Trước tiên chạy lại các ca nền TB02–TB06 trên bản sao với cấu hình hiện tại để phát hiện sai lệch. Khi chốt thiết kế đợt 1, bổ sung trường cấu hình, cập nhật thao tác đọc và lưu, tính mốc, lọc người nhận rồi mới mở biểu mẫu. Chạy đầy đủ TB01–TB08 trước khi thử trong công ty. Đợt 2 thực hiện TB09 trước TB10 và TB11. Phần nghe thử của TB12 có thể làm độc lập, phần gửi thử cần đăng ký ở TB09.

**Đợt 1 · Nghiệm thu cài đặt và chuông Hợp đồng**

- [x] **TB03 · Kiểm tra trên máy phát triển ngày 23/12/2026.** Với hai hồ sơ thử ở bước Pháp chế có thời điểm giao giả lập, bộ quét tự động đã ghi một lần nhắc trước hạn cho HD-19 và một lần báo quá hạn cho HD-20. Mỗi hồ sơ có một tin chưa đọc cho đúng tài khoản nhận. Chưa xác nhận tiếng chuông trên thiết bị người nhận.
- [ ] **TB01.** Thử cấu hình bằng hai tài khoản, hai công ty, hai tab. Gửi dữ liệu sai và thử sau khi thu hồi quyền. **Kết quả cần đạt.** Chỉ đúng quyền được lưu. Không ghi đè bản mới, nhật ký có trước và sau, dữ liệu cũ giữ nguyên.
- [ ] **TB02.** Dùng đồng hồ giả lập cho toàn bộ bảng ví dụ, thêm 07:29, 07:30, 11:30, 11:31 thứ Bảy, Chủ nhật và ngày lễ trong tuần. **Kết quả cần đạt.** Xem thử và DB khớp. Không có mốc nhắc trước khi giao hoặc từ giờ đến hạn trở đi.
- [ ] **TB03.** Quét lúc trước mốc, đúng mốc, đúng hạn, sau hạn 1 giây. Thử bật từng loại, tắt cả hai và đổi cấu hình giữa lượt. **Kết quả cần đạt.** Đúng số tin trên mỗi tài khoản, tin giao còn nguyên chức năng. Không đổi hạn hoặc chính sách đã chốt.
- [ ] **TB04.** Giao nhóm, giao lại trước và sau mốc, thu hồi, tự duyệt, trả sửa, trình lại, thẩm định lại một hoặc hai phòng, duyệt 3/4 và kiêm hai vai trò. **Kết quả cần đạt.** Chỉ nhắc đúng người còn phiếu. Không tiếp tục nhắc đợt cũ, không phát cho cấp chưa đến lượt.
- [ ] **TB05.** Hai tiến trình cùng quét, duyệt đồng thời với nhắc, lỗi giữa ghi dấu và ghi chuông, mất mạng, chạy bù qua hạn, lô đầu đầy. **Kết quả cần đạt.** Không có dấu thiếu tin do lỗi giao dịch, không trùng, không nhắc sớm sau hạn, lô sau vẫn được xử lý.
- [ ] **TB06.** Mất quyền, chuyển chủ tài khoản, khác công ty, đánh dấu đã đọc từ máy khác, hai tab, bấm tin cũ, báo cáo sai khác, lọc và phân trang. **Kết quả cần đạt.** Số đếm và chi tiết cùng quyền, đúng đích, không phát lại âm cũ. Tin chỉ xem và chat không lộ dữ liệu.
- [ ] **TB07.** Đóng hết trình duyệt, để quá mốc, mở lại. Thử tin giao Công việc, Quy trình, Kế hoạch năm, ĐNTT. Kiểm tra PC01 trên 320/390 px, máy tính, sáng/tối và bàn phím. **Kết quả cần đạt.** Có tin trong DB khi đóng trang. Không ảnh hưởng nguồn khác. Đọc được trạng thái bằng chữ, thao tác và lưu không tràn.
- [ ] **TB08.** Thực hiện [quy trình mở thử và dừng](#van-hanh) trên dữ liệu cách ly. **Kết quả cần đạt.** Có bằng chứng đối chiếu số người nhận, độ trễ, phục hồi và dừng gửi an toàn.

**Đợt 2 và 3 · Sau khi nghiệm thu chuông**

- [ ] **TB09 · Đăng ký.** Thử cho phép, từ chối, chặn ở hệ điều hành, trình duyệt thiếu hỗ trợ, đăng ký lỗi, khóa phiên, đăng xuất, máy dùng chung và nhiều thiết bị. Xác nhận tắt một thiết bị không tắt chuông hoặc thiết bị khác.
- [ ] **TB10 · Gửi nền.** Thử Chrome/Edge máy tính, Android và iPhone thật qua HTTPS, mở tab, ẩn tab, đóng tab, khóa máy, mất mạng rồi kết nối lại. Đo lúc ghi chuông, dịch vụ nhận và lúc thiết bị hiện tin. Kiểm tra nội dung màn hình khóa và nhấn mở sau đổi quyền.
- [ ] **TB11 · Khôi phục kênh đẩy.** Thử đăng ký không còn hiệu lực, lỗi tạm, giới hạn tốc độ, hai tiến trình gửi, lệnh hết hạn, dịch vụ ngừng. Không làm mất chuông, không thử vô hạn, nhật ký không chứa bí mật. Ghi nhận giới hạn giao tin thực tế theo nền tảng.
- [ ] **TB12 · Thử âm và tin.** Thử bật/tắt loa, nghe thử khi đang tắt, trình duyệt chặn phát âm, tin thử thành công và lỗi. Không đổi trạng thái đọc, chính sách công ty hay phát tin cho tài khoản khác.

<a id="van-hanh"></a>

### 6. Mở thử, giám sát và dừng gửi

1. **Chuẩn bị.** Chốt phạm vi [quyết định](#quyet-dinh) của đợt. Rà SQL, sao lưu và phục hồi thử trên DB riêng. Kiểm tra số lượt, khóa, chỉ mục và chênh lệch Prisma trước và sau. Khi thực hiện mới cập nhật [kiến trúc](../ARCHITECTURE.md), [từ điển dữ liệu](../DATABASE-DICTIONARY.md), biến môi trường và hướng dẫn chạy theo thay đổi thật.
2. **Chạy thử không gửi.** Với tài khoản thử và thời gian giả lập, liệt kê hạn, loại mốc, người được nhận và lý do bỏ qua trong phạm vi cho phép. Đối chiếu với hồ sơ. Không ghi dấu, không sửa chuông, không gọi dịch vụ bên ngoài. Không đổi giờ máy thật hoặc rút ngắn hạn trong công ty đang vận hành.
3. **Mở giới hạn.** Bắt đầu với một công ty thử và lượt mới trên môi trường cách ly. Hàm quét hỗ trợ lọc công ty, bộ chạy tự động hiện quét mọi công ty. Nếu dùng môi trường chung, cần giới hạn phạm vi chạy thử trước khi bật. Ghi giờ chạy thành công cuối, số hạn đã xét, tin ghi được, bỏ qua, trùng, lỗi, độ trễ và tuổi của mốc còn tồn. Đề xuất cảnh báo vận hành nếu bỏ lỡ hai chu kỳ liên tiếp. Chỉ ghi số liệu và mã lỗi cần thiết.
4. **Nghiệm thu.** Mục tiêu thử khi tải bình thường là ghi chuông ở vòng quét đầu đủ điều kiện. Đo riêng thời gian quét và thời gian tab hiển thị nhận thay đổi. Lưu bằng chứng cục bộ trong `outputs/`. Ghi rõ môi trường, trường hợp chưa đạt, phạm vi mở và người phụ trách theo dõi.
5. **Dừng và phục hồi.** Đặt `CONTRACT_REMINDERS=off` và khởi động lại mọi tiến trình ERP để dừng quét toàn hệ thống. Thiết kế kênh đẩy có thể tạm dừng riêng mà vẫn giao việc và tính hạn. Dừng quét vẫn giữ mốc đã lưu. Không xóa dấu, không đặt lại đã đọc. Khi chạy lại, kiểm tra hiệu lực, loại mốc cũ và tin hết hạn trước khi mở gửi. Nếu phải lùi mã, giữ cấu trúc DB bổ sung tương thích và đối chiếu các lượt tạo trong thời gian chuyển đổi.
