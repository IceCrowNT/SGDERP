# Tài khoản mặc định, hồ sơ cá nhân và dashboard

Cập nhật **20/11/2026 — chính sách mật khẩu tạm được chốt lại, bắt buộc đổi khi cấp mới/reset; nút hiện/ẩn mật khẩu giữ nguyên; bổ sung định hướng dashboard cho mẫu quy trình kéo thả và thông báo trong ứng dụng, chưa triển khai phần mở rộng**. Tài khoản cơ bản dùng được dashboard và tự sửa thông tin cá nhân; quyền nghiệp vụ cấp riêng. Migration cộng thêm cờ đổi mật khẩu và DEFAULT; giữ tài khoản/quyền nghiệp vụ hiện có.

## 1. Hiện trạng trước triển khai (mốc kiểm tra 05/11)

| Phần | Hiện trạng và vấn đề |
| --- | --- |
| Workflow | Đã có mẫu, hồ sơ, hộp việc và xử lý tuần tự. DB vận hành chưa có mẫu và chưa role nào được cấp quyền WORKFLOW; vì vậy admin cũng chỉ thấy hướng dẫn sang `/roles` |
| Quyền admin | Không có đặc quyền ngầm theo tên ADMIN. Quyền TASK/APPROVAL cũ không thay thế WORKFLOW |
| Tạo nhân sự/tài khoản | Đã tách người và tài khoản. Tạo kèm tài khoản hiện buộc nhập tên đăng nhập, mật khẩu, chọn role |
| Role cơ bản | Chưa có DEFAULT; STAFF đang có HR VIEW và TASK VIEW nên không dùng STAFF thay cho nhóm tối thiểu mới |
| Profile | Có sẵn trường liên hệ, địa chỉ, ảnh trong `nhan_su`; chưa có trang cá nhân, tải ảnh hoặc tự đổi mật khẩu |
| Dashboard | Đang lấy số liệu HR toàn công ty, phụ thuộc HR VIEW. Các số đếm là dữ liệu thật nhưng chưa phản ánh việc của người đăng nhập; thanh tiến độ và thông tin kỹ thuật không phục vụ mục tiêu mới |

## 2. Luồng cấp tài khoản

Giữ **một nhân sự có 0..N tài khoản**. Không tự tạo tài khoản hàng loạt cho hồ sơ đã có.

1. Khi thêm người: nhập họ tên, chọn phòng và tình trạng làm việc; mã nhân sự vẫn tự cấp, bất biến.
2. Có lựa chọn **Tạo tài khoản đăng nhập**. Chọn sẵn khi tạo người đang làm việc và người thao tác có cả HR MANAGE + ACCOUNTS MANAGE; có thể bỏ chọn. Người chỉ có HR MANAGE vẫn tạo được hồ sơ riêng.
3. Khi chọn: xem trước tên đăng nhập tự sinh, hiển thị **Quyền cơ bản (DEFAULT)**, không bắt chọn role. Quyền bổ sung để trong mục mở rộng hoặc cấp sau tại `/accounts`/`/roles` theo quyền người thao tác.
4. Lưu nhân sự, tài khoản, liên kết role và audit trong một transaction. Nếu cấp tài khoản thất bại, không để lại hồ sơ dở dang; báo lỗi cụ thể và cho phép bỏ lựa chọn tạo tài khoản.
5. Mật khẩu khởi tạo tự sinh ngẫu nhiên riêng hoặc nhập trong tùy chọn nâng cao, chỉ hiển thị một lần sau tạo thành công để bàn giao. Không dùng chung mật khẩu mặc định. Theo quyết định 20/11/2026, mật khẩu được cấp là mật khẩu tạm; tài khoản mới phải đổi ở lần đăng nhập đầu trước khi sử dụng hệ thống. Cho phép nhập lại chính mật khẩu tạm làm mật khẩu mới; vẫn phải hoàn tất form xác nhận. Sau khi lưu thành công, không ép đổi lại ở mỗi lần đăng nhập. Ô nhập mật khẩu tại Nhân sự và Tài khoản có con mắt hiện/ẩn, mặc định ẩn.

Trang `/accounts` áp dụng cùng mặc định khi tạo thêm tài khoản cho người đã có. Người đã nghỉ không được cấp tài khoản mở. Tài khoản hiện có giữ nguyên tên, mật khẩu, cờ bắt buộc đổi và quyền. Khi quản trị viên chủ động reset mật khẩu của tài khoản đã có, vẫn bắt người dùng đổi ở lần đăng nhập tiếp theo và hiển thị đúng lời nhắc bàn giao.

### Quy tắc tên đăng nhập

**Tên cuối + chữ cái đầu của họ và tên đệm**, bỏ dấu (gồm `đ → d`), viết thường, bỏ khoảng trắng/ký tự không hợp lệ.

| Họ tên | Tên đăng nhập khi chưa có / khi bị trùng |
| --- | --- |
| Dương Hoàng Nam | `namdh` |
| Đinh Hoài Nam, khi đã có `namdh` | `namdh1` |
| Người tiếp theo cùng kết quả chuẩn hóa | `namdh2` |
| Tên không chuẩn hóa được hoặc quá ngắn | Dùng `nv` + ID nhân sự, vẫn kiểm tra trùng |

- Tên chỉ có một từ dùng từ đó nếu hợp lệ; giới hạn độ dài theo validation hiện hành, chừa chỗ cho hậu tố số.
- Kiểm tra trùng **toàn hệ thống**, đúng unique hiện tại của `tai_khoan.ten_dang_nhap`; tên của tài khoản khóa vẫn được tính là đã dùng.
- Bản xem trước chưa giữ chỗ. Server cấp tên cuối khi lưu, khóa advisory toàn hệ thống `(260127, 0)` cho mọi action tạo tài khoản, rồi chọn hậu tố còn trống. Unique DB là ràng buộc cuối; xung đột do ghi SQL ngoài ứng dụng sẽ rollback và báo thử lại. Không chỉ kiểm tra trước ở trình duyệt.
- Đổi họ tên hoặc chuyển phòng không đổi tên đăng nhập. Tên đăng nhập không thay ID nhân sự hoặc mã nhân sự.

## 3. Quyền cơ bản và quyền nghiệp vụ

`DEFAULT` là **nhóm hệ thống “Nhân viên cơ bản”** của mỗi công ty, gán khi tạo tài khoản mà không chọn quyền bổ sung. Không đổi tên hoặc giảm quyền role STAFF đang sử dụng.

| Lớp quyền | Nội dung |
| --- | --- |
| Cá nhân, có sẵn cho tài khoản đăng nhập hợp lệ | Dashboard của mình; xem hồ sơ mình; sửa liên hệ/ảnh; đổi mật khẩu của tài khoản đang đăng nhập |
| Quyền nghiệp vụ, theo role trong DB | Xem/quản lý HR, tài khoản, phân quyền, nhật ký, tạo/duyệt/thực hiện/điều phối quy trình |
| Phân công thực tế | Ai phụ trách phòng nào, ai được giao bước nào; không suy từ chức danh hoặc role |

Quyền cá nhân là nền chung cho **mọi tài khoản hợp lệ**, kể cả admin hoặc tài khoản không gắn nhân sự; không kiểm tra tên role DEFAULT để mở quyền. Người có quyền quản lý vai trò cấu hình được quyền nghiệp vụ của DEFAULT. Khi lưu, mọi tài khoản gắn vai trò đó hưởng quyền theo ma trận mới. `/roles` hiển thị rõ các khả năng cá nhân có sẵn, tách khỏi ma trận nghiệp vụ.

Mọi action cá nhân lấy ID tài khoản, nhân sự và công ty từ phiên đang đăng nhập; không tin ID do form gửi. Không cần HR VIEW/MANAGE để sửa chính mình. Không cộng quyền giữa hai tài khoản của cùng người. Tài khoản khóa hoặc nhân sự đã nghỉ không có quyền truy cập cá nhân.

## 4. Trang `/profile` — Hồ sơ của tôi

Mở **Hồ sơ của tôi** từ menu tài khoản ở góc phải. Bố cục gồm ảnh, tên, chức vụ, thẻ **Thông tin cá nhân** và thẻ **Tài khoản và mật khẩu**. Trên điện thoại, các thẻ xếp thành một cột.

| Dữ liệu | Tự sửa? | Nơi lưu / cách xử lý |
| --- | --- | --- |
| Ảnh đại diện | Có: tải lên, thay, xóa | `nhan_su.duong_dan_anh_dai_dien`; các tài khoản cùng người dùng chung ảnh |
| Điện thoại, email, địa chỉ | Có | Các cột sẵn có trong `nhan_su`; cập nhật cả khi HR xem hồ sơ |
| Họ tên, mã nhân sự, ngày sinh, ngày vào làm, phòng, chức vụ, tình trạng | Chỉ xem | HR điều chỉnh; không cho tự đổi cơ cấu hoặc trạng thái làm việc |
| Tên đăng nhập, vai trò, phòng đang phụ trách | Chỉ xem | Không đổi quyền qua profile |
| Mật khẩu | Có | Mật khẩu hiện tại, mật khẩu mới, nhập lại; các trường có `*`, lỗi tại trường tương ứng |
| Ghi chú HR, metadata nhập liệu | Không hiển thị trên profile | Không đưa nguyên bản hồ sơ HR vào dữ liệu trả về cho người dùng |

- Tài khoản hệ thống không gắn nhân sự: vẫn có dashboard và đổi mật khẩu; hiển thị tên tài khoản, không tạo người giả hoặc cho tự gắn vào hồ sơ khác.
- Người dùng chọn ảnh JPEG/PNG/WebP ở dung lượng gốc. Trình duyệt cắt vuông từ tâm, thu nhỏ về tối đa 512 × 512 và gửi bản PNG. Máy chủ kiểm tra nội dung, lưu WebP với tên tự sinh. Lưu ngoài Git, phục vụ qua route có kiểm tra quyền; không nhận URL ảnh tùy ý. Chỉ bỏ file cũ sau khi lưu DB thành công.
- Đổi mật khẩu tăng phiên bản đăng nhập, thu hồi phiên cũ, cấp lại phiên hiện tại sau xác thực; không đổi mật khẩu tài khoản khác của cùng người. Mật khẩu tạm có thể dùng ở bước đổi bắt buộc đầu tiên.
- Chỉ ghi audit các trường thay đổi cần thiết; không ghi mật khẩu, token hoặc nội dung ảnh. Thông báo thành công, trạng thái đang lưu và lỗi phải rõ ràng.

## 5. Dashboard là bàn làm việc của chính người dùng

Trong [ba tab của Bàn làm việc](plans/PROFILE-DASHBOARD-CHECKLIST.md#đến-lượt-tôi-trên-bàn-làm-việc), **Tổng hợp** mở mặc định. Tab này đặt hộp việc cá nhân lên đầu, tiếp đến là công việc AI đã lưu. Chuyển góc nhìn giữ hội thoại và bản nhập.

| Góc nhìn | Nội dung |
| --- | --- |
| Tất cả | Hợp nhất bốn nhóm cá nhân bên dưới. Ưu tiên việc cần xử lý khi một hồ sơ xuất hiện ở nhiều nhóm. Hai thẻ hạn lọc từ Việc cần làm. Điều phối và nháp có bộ lọc riêng. |
| Cần tôi xử lý | Ticket đến lượt nhận, thực hiện, bổ sung, nghiệm thu và bước quy trình đang giao đúng người, đủ quyền. Có cả việc kế hoạch chưa xong giao cho nhân sự có quyền cập nhật, hợp đồng và đề nghị thanh toán đến lượt. Các việc quá hạn hoặc đến hạn trong 72 giờ được ưu tiên theo hạn. |
| Việc khởi tạo | Phiếu giao việc, quy trình, hợp đồng và ĐNTT của mình đã gửi, còn mở. Khi hồ sơ quay lại mình bổ sung, hồ sơ cũng nằm trong Việc cần làm. |
| Việc đã tham gia | Hồ sơ người khác gửi còn mở, mình có tham gia và còn quyền đọc, hiện không đến lượt mình. Hiển thị vai trò, thời điểm xử lý nếu có và bước hiện tại. |
| Việc đã kết thúc | Toàn bộ kết quả liên quan gồm hoàn thành, hủy, từ chối kết thúc hoặc dừng. Phiếu bị từ chối có thể được phân công lại và đổi nhóm. ĐNTT tính đến khi duyệt xong. Việc kế hoạch chỉ tính mục giao cho mình trong kế hoạch đang có hiệu lực theo quyền cập nhật. |
| Điều phối | Theo quyền quản lý, các ticket chờ nhận hoặc bị từ chối thuộc phòng mình phụ trách và hồ sơ quy trình có bước tạm dừng thuộc công ty. |
| Bản nháp của tôi | Hồ sơ quy trình, ĐNTT và hợp đồng mình soạn chưa gửi. |

Số đếm dùng toàn bộ dữ liệu được phép xem. Khi mở Tất cả, giao diện gộp theo loại nguồn và ID trước khi đếm và chia trang. Mỗi bộ lọc và danh sách khi bấm vào dùng cùng điều kiện lọc; mỗi trang giữ tối đa 10 dòng, kể cả trang có nhiều nguồn. Hai tài khoản của cùng nhân sự có thể xem cùng hồ sơ cá nhân nếu đủ quyền, nhưng không kế thừa quyền của nhau.

<a id="tien-do-hop-viec"></a>
### Tiến độ theo bước trên Bàn làm việc

Tỷ lệ bằng số bước đã hoàn thành còn hiệu lực chia tổng số bước nghiệp vụ, làm tròn đến phần trăm nguyên. Mốc 100% dành cho kết quả thành công. Đây là quy ước hiển thị của Sao Đỏ. Các bước có giá trị ngang nhau dù thời lượng khác nhau.

| Nguồn | Cách xác định bước |
| --- | --- |
| Phiếu giao việc | Gửi, nhận, báo xong, nghiệm thu nếu có. Trả bổ sung sau báo xong đưa phiếu về mốc đã nhận. |
| ĐNTT | Theo danh sách ký của lượt trình, gồm người lập. Trả người lập làm lại là 0 bước của lượt mới. Phiếu cũ giữ đúng số cấp duyệt. |
| Hợp đồng | Theo tuyến duyệt nội bộ, thẩm định, thương thảo, duyệt đồng thời, ký nháy, bản quét và lưu. Thẩm định lại tính các vai trò trong phạm vi hiện hành. Mỗi vai trò duyệt đồng thời chỉ tính một lần theo phiên bản và đợt. |
| Quy trình | Đếm bước thực hiện và phê duyệt trên sơ đồ đã phát hành. Loại điểm đầu, cuối, tách, hợp và đường quay lại. Với mẫu tuần tự cũ, dùng danh sách bước. |
| Kế hoạch năm | Hai mốc bắt đầu và hoàn thành của từng mục. Không tính theo số giờ, điểm hoặc tỷ lệ việc con. |

Khi trả về trong một nhánh song song, giữ kết quả còn hiệu lực của các nhánh khác. Khi quay về trước điểm tách, tính lại cả nhóm. Điều kiện chờ đủ nhánh tham khảo [Camunda](https://docs.camunda.io/docs/components/modeler/bpmn/parallel-gateways/). Nếu có nhiều đường thay thế và chưa xác định được mẫu số thì chỉ hiện bước xử lý theo nguyên tắc [IBM Carbon](https://www.carbondesignsystem.com/building-blocks/core/components/progress-bar/guidelines).

Bỏ các thống kê HR toàn công ty khỏi trang chủ cá nhân, khối công nghệ, thanh tiến độ không có tiêu chí và nhãn “nhân sự tiêu biểu” không có căn cứ. Dấu thông báo chỉ đưa lại cùng dữ liệu thông báo thật; số chưa đọc không được suy từ dữ liệu mẫu hoặc dùng thay điều kiện quyền. Ô tìm kiếm chỉ đưa lại khi có chức năng thật.

## 6. Mở được workflow để dùng thử

Luồng khởi tạo giữ kiểm tra quyền ở server:

1. Quyền workflow được cấp tập trung tại **Vai trò và phân quyền** (`/roles`): người có ROLES MANAGE cấu hình quyền cho vai trò rồi gán cho tài khoản. Người sử dụng nhận quyền ngay, không phải xác nhận kích hoạt. Truy cập `/workflows` khi thiếu quyền chỉ hiện thông báo; liên kết tới `/roles` dành cho người quản lý phân quyền.
2. Người có WORKFLOW MANAGE: mở đầy đủ giao diện mẫu/hồ sơ/điều phối, kể cả chưa có mẫu. Hiển thị **Chưa có mẫu quy trình** cùng nút **Tạo mẫu đầu tiên**; không tiếp tục dẫn vòng sang trang role.
3. Người không có quyền quy trình hoặc quản lý phân quyền: thông báo thiếu quyền và nút về dashboard; không có nút tự cấp quyền.
4. Người quản lý dùng nút tạo mẫu đầu tiên để tạo mẫu thử, ví dụ “Hỗ trợ IT”, ở trạng thái nháp. Chưa tự tạo mẫu hoặc chọn người dùng thật. Người quản lý chọn người gửi, head/người duyệt và IT thực hiện; kiểm tra tài khoản đủ quyền rồi mới phát hành. Admin không gắn nhân sự vẫn cấu hình được, không được giả làm người gửi/duyệt.

Việc cấp quyền chỉ diễn ra khi người quản trị lưu phân quyền tại `/roles`; không tự tạo role hoặc gán quyền từ trang workflow. Mẫu thử không tự phát hành, không tự gửi yêu cầu và không dùng chức vụ để chọn người duyệt.

## 7. Phạm vi DB và thứ tự thực hiện

- Tái sử dụng 14 bảng hiện có; không thêm bảng profile/dashboard, không gộp nhân sự với tài khoản.
- Dữ liệu mới: role DEFAULT cho từng công ty. Đã thêm `tai_khoan.bat_buoc_doi_mat_khau Boolean @default(false)`; theo quyết định 20/11 cấp mới và reset đặt `true`; seed chỉ bật khi tạo mới admin, không sửa nhánh cập nhật. Tự đổi mật khẩu thành công đặt `false`. Không đổi schema hoặc cập nhật hàng loạt tài khoản cũ.
- Mã DEFAULT cố định theo công ty. Seed và luồng cấp tài khoản giữ các quyền quản trị đã cấu hình cho vai trò.
- Cấu hình nơi lưu ảnh bền vững trên server và sao lưu cùng DB; ảnh, file tạm không đưa lên Git. Mặc định `var/avatars/`, có thể đặt `AVATAR_STORAGE_DIR` đến volume bền vững; dùng sharp chuẩn hóa ảnh, xem kiến trúc.

**Thứ tự:** sửa khởi tạo workflow → tài khoản mặc định/tên đăng nhập → profile → dashboard cá nhân → kiểm thử tích hợp. Tiêu chí và trạng thái tại [checklist](plans/PROFILE-DASHBOARD-CHECKLIST.md).
