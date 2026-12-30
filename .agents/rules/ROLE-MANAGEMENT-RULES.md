# QUY TẮC VAI TRÒ VÀ PHÂN QUYỀN

Nghiệp vụ hiện hành; thiết kế DB, phạm vi còn kế hoạch và kết quả triển khai tại [Plan phân quyền](../../docs/plans/ROLE-MANAGEMENT-CHECKLIST.md).

- Quyền hiệu lực lấy từ tài khoản → vai trò → quyền trong DB. Không có JSON permissions trên role; không suy đặc quyền từ mã ADMIN/IT_ADMIN, chức vụ hay head. Không cộng quyền giữa các tài khoản cùng nhân sự.
- `permissionLevels` hợp nhất VIEW/MANAGE có `pham_vi=ALL`; không nâng grant theo phạm vi hẹp thành toàn công ty. Catalog tại `role-catalog.ts`. MANAGE gồm VIEW cho các nhóm dùng hai mức này; quyền workflow theo [rule workflow](WORKFLOW-RULES.md).
- Thẻ quản trị trong chat hiển thị tác động trước khi người dùng xác nhận. Mỗi lần đổi quyền của vai trò chỉ thay một mức hoặc một quyền thao tác. Kiểm tra lại vai trò, nguồn hội thoại, quyền quản trị và phiên bản trước khi ghi cùng biên nhận và lịch sử hoạt động.
- `/hr/leave` và các thao tác lưu, xuất Excel cần `HR_LEAVE MANAGE` riêng theo [quy tắc nghỉ phép](HR-ATTENDANCE-RULES.md).
- `/accounts` cần ACCOUNTS MANAGE; `/roles` cần ROLES VIEW/MANAGE; nhật ký cần AUDIT VIEW. HR MANAGE chỉ quản lý hồ sơ/cơ cấu, không tự cấp quyền tài khoản.
- Người chỉ quản lý tài khoản không được sửa tài khoản hoặc gán role có quyền vượt quyền của mình; kiểm tra cả quyền cũ và mới, kể cả đặt lại mật khẩu. ROLES MANAGE được quản lý ma trận và cấp quyền trong công ty.
- Luôn giữ ít nhất một tài khoản sử dụng được có cả ACCOUNTS MANAGE và ROLES MANAGE; hai quyền có thể đến từ hai role. Chặn mọi thay đổi/nghỉ việc làm mất quản trị cuối cùng.
- Mã role bất biến; không xóa role hệ thống hoặc đang dùng. Khi sửa chỉ đổi grant trong catalog hiện hành, giữ grant ngoài ma trận; không tự chuyển quyền cũ thành quyền mới. Không dùng seed để phục hồi quyền bị thu hồi.
- Gán role không mở tài khoản khóa. Đổi mật khẩu, người sở hữu hoặc trạng thái cho phép đăng nhập thu hồi phiên theo phiên bản đăng nhập. Sửa tên hiển thị, vai trò hoặc grant có hiệu lực theo dữ liệu hiện hành từ DB ở request tiếp theo. Mutation có kiểm tra version `updated_at` và audit; khóa theo plan.
- Trong mọi luồng duyệt hiện tại và về sau, người lập hoặc người trình được duyệt và trả bổ sung khi có quyền hiệu lực, đúng phạm vi và đến lượt mình. Gửi và xử lý là hai thao tác riêng, mỗi lượt ghi nhận người thực hiện và quyết định. Áp dụng cùng điều kiện cho giao việc, thông báo, danh sách, giao diện và lệnh ghi. Kiểm thử cả người lập đủ quyền và người lập thiếu quyền hoặc chưa đến lượt.
- Cấp quyền tập trung tại Vai trò và phân quyền (hoặc gán role có sẵn trong quản lý tài khoản theo quyền người thao tác). Trang nghiệp vụ không tự cấp hay yêu cầu người dùng xác nhận kích hoạt. Menu, trang và action dùng cùng chính sách quyền; revalidate layout sau thay đổi.
- DEFAULT và khả năng cá nhân sẵn có theo [rule cá nhân](PROFILE-DASHBOARD-RULES.md). Tài khoản đăng nhập bằng username duy nhất, không dùng mã nhân sự làm tên đăng nhập chung cho nhiều tài khoản.

## Vai trò mẫu và mở rộng quyền

- Trong nhóm Hợp đồng, quản trị viên cấp riêng hai quyền `KHDT_APPROVE` và `BQLDA_APPROVE` cho hai cấp [duyệt nội bộ của KHĐT](CONTRACT-MANAGEMENT-RULES.md#duyet-noi-bo-khdt). Mỗi quyền chỉ cho phép tiếp nhận và xử lý đúng lượt của cấp đó. Quyền đọc toàn bộ và phiếu Trưởng phòng khi đồng duyệt vẫn xét riêng theo PC01.
- Quyền [Quản lý hợp đồng](CONTRACT-MANAGEMENT-RULES.md#quyền-đọc-hợp-đồng) (`CONTRACT / MANAGE / ALL`) cấp riêng tại nhóm Hợp đồng. Vai trò chỉ có quyền đọc toàn bộ hoặc lưu trữ không tự nhận quyền này.
- Quyền `CONTRACT / MANAGE_DEADLINES / ALL` cho xem và thay đổi hạn từng bước của công ty tại [Cài đặt thông báo](SYSTEM-SETTINGS-RULES.md). Cấp riêng, không kèm quyền xem hồ sơ hay duyệt.
- Cấp **Tạo ĐNTT** (`PAYMENT_CREATE MANAGE`) và **Xem toàn bộ ĐNTT** (`PAYMENT_VIEW_ALL VIEW`) độc lập. DEFAULT được cấp sẵn quyền tạo một lần và quản trị có thể thu hồi. Quyền tiếp nhận cũ `ACCOUNTING_REQUEST VIEW` được giữ cho phiếu cũ, không còn trong ma trận cấp mới và không tự đổi thành quyền xem toàn bộ. Bốn quyền `PAYMENT_ACCOUNTANT`, `PAYMENT_CHIEF`, `PAYMENT_CFO`, `PAYMENT_DIRECTOR` mức `MANAGE` cho xử lý đúng cấp tương ứng. Trưởng phòng xác định theo phòng của người lập. [Hồ sơ kế toán](ACCOUNTING-REQUESTS-RULES.md)
- `ACCOUNTING_SOP VIEW` cho tra cứu bộ mẫu kế toán trong công ty. `MANAGE` cho tạo và chỉnh mẫu. Bấm Lưu phát hành phiên bản đang dùng. Quản trị cấp qua ma trận tại `/roles`. [Quy tắc Kế toán](ACCOUNTING-REQUESTS-RULES.md)

- `AI MANAGE_CONNECTIONS` quản lý kết nối/model/tác vụ/ngân sách kết nối; `AI MANAGE_LIMITS` sửa hạn mức tài khoản; `AI VIEW_USAGE` xem metadata sử dụng tại `/settings/ai`. Đối chiếu khoản chưa rõ cần cả MANAGE_LIMITS và VIEW_USAGE. Các quyền này độc lập quyền chat và tài sản/vị trí. Ma trận chỉ có hành động AI đã triển khai; payload cũ thiếu `aiActions` giữ grant, mảng rỗng thu hồi. Điều hướng theo [rule cài đặt](SYSTEM-SETTINGS-RULES.md).

- Chỉ khởi tạo ADMIN, DEFAULT và một role HCNS (`HR_MANAGER`, nhãn Quản lý hành chính nhân sự). HCNS là role tùy chỉnh; ADMIN/DEFAULT là role hệ thống. Không sinh sẵn role theo mọi chức danh/phòng ban hoặc tái tạo role nghiệp vụ đã bị xóa.
- Quản trị viên tùy chỉnh role bằng quyền đã có tại `/roles`. Quyền cho tính năng mới phải có kiểm tra server/phạm vi, catalog, validation và migration tương ứng trước khi đưa vào ma trận; quy trình mở rộng tại plan. Không tự gán quyền mới cho các role đang dùng.

## Giao diện quản lý

- Bên dưới mỗi lựa chọn quyền, ghi bằng tiếng Việt thao tác được phép, phạm vi dữ liệu và quyền cần có kèm theo. Tab Gán vai trò hiển thị thông tin tài khoản và tên vai trò hiện có. Khi gán, giữ bản nháp riêng theo tài khoản trong trang. Cho xem quyền tăng, mất và quyền vẫn còn từ vai trò khác trước khi lưu. Cảnh báo quyền cần đi kèm chỉ để tham khảo. Quyền tổng hợp theo lựa chọn nằm trong mục thu gọn, mô tả chi tiết thuộc tab Danh sách vai trò. Cập nhật chú thích cùng lúc với thay đổi cách máy chủ kiểm tra quyền.

- Danh sách vai trò lọc theo phân hệ và quyền, tìm không dấu theo tên, mã hoặc tên quyền. Một vai trò có thể thuộc nhiều nhóm và chỉ tính một lần trong tổng. Ưu tiên vai trò cấp trực tiếp với ít quyền kèm theo, ghi rõ quyền rộng hơn và quyền ngoài ma trận. Khi tạo, gợi ý vai trò trùng bộ quyền trong ma trận, bỏ qua vai trò có quyền ngoài ma trận. Không tự gộp hoặc chặn tạo. Tạo, sửa và xem quyền dùng trang riêng. Chọn phân hệ hoặc tìm không dấu trên toàn bộ quyền để mở đúng lựa chọn. Mức quyền loại trừ nhau dùng nút chọn một. Các thao tác độc lập dùng ô tích.
- Giữ bản nháp khi chuyển phân hệ. Trước khi lưu, cho xem từng lựa chọn trước và sau, số quyền cấp hoặc thu hồi và số tài khoản đang gắn vai trò. Mức “Không cấp” chỉ có hiệu lực trên vai trò đang sửa.
- Nút xóa role tùy chỉnh mở xác nhận hoặc danh sách tài khoản cần gỡ; có lối vào đổi vai trò từng tài khoản. Chặn xác nhận khi còn gán, không tự gỡ quyền. Role hệ thống ghi rõ lý do không xóa; người có ROLES MANAGE được chỉnh quyền của DEFAULT. Khi tạo tài khoản, kiểm tra quyền được phép cấp cả khi ERP tự chọn DEFAULT.
