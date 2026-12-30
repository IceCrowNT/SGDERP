# QUY TẮC TÀI KHOẢN MẶC ĐỊNH VÀ KHÔNG GIAN CÁ NHÂN

Nghiệp vụ hiện hành; tiến độ và thiết kế DB tại [Plan cá nhân](../../docs/plans/PROFILE-DASHBOARD-CHECKLIST.md), bố cục/luồng chi tiết tại [Thiết kế cá nhân](../../docs/THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md).

## Tài khoản và mật khẩu

- Người có quyền ACCOUNTS MANAGE được đổi tên đăng nhập của tài khoản trong công ty tại `/accounts`. Tên phải duy nhất trên hệ thống. Lần đăng nhập kế tiếp dùng tên mới. Nếu chỉ đổi tên, ID, phiên đang dùng, mật khẩu, hồ sơ và vai trò được giữ nguyên. Nhật ký lưu tên trước và sau khi đổi.

- Dashboard/profile là khả năng nền của mọi tài khoản hợp lệ, không cần HR hoặc tên role đặc biệt. Khi khởi tạo, DEFAULT được cấp [quyền tạo ĐNTT](ROLE-MANAGEMENT-RULES.md) một lần. Người có ROLES MANAGE được chỉnh ma trận tại /roles. Mã DEFAULT được giữ cố định và vai trò hệ thống được bảo vệ khỏi việc xóa.
- Tạo tài khoản không chọn role dùng DEFAULT. Username/mật khẩu có thể tự sinh, không bắt nhập ở form cơ bản; mục nâng cao tùy chọn. Tên theo tên cuối + chữ đầu họ/đệm, bỏ dấu/viết thường, trùng thêm số; chi tiết và ví dụ tại thiết kế. Không tự tạo hàng loạt hoặc đổi tài khoản hiện có.
- Cấp kèm hồ sơ theo quyền ở [rule HR](HR-RULES.md); lưu người/tài khoản/role/audit nguyên tử. Sau lưu giữ màn hình bàn giao mật khẩu một lần tới khi người cấp đóng, không lưu credential vào localStorage/log/audit. Ô mật khẩu cấp tài khoản tại Nhân sự và Tài khoản có nút con mắt hiện/ẩn; mặc định ẩn, không đổi giá trị hoặc gửi form khi bấm.
- Tài khoản cấp mới tại Nhân sự/Tài khoản phải đổi mật khẩu khởi tạo ở lần đăng nhập đầu, dù mật khẩu do admin nhập hay tự sinh; admin reset cũng cấp mật khẩu tạm và bật lại yêu cầu đổi. Seed chỉ bật cờ khi tạo mới tài khoản quản trị, không đổi tài khoản đã có. Không ép đổi lại sau mỗi lần đăng nhập hoặc khi chỉ sửa tên/quyền; giữ cờ hiện tại của tài khoản cũ. `getSession()` mặc định chặn nghiệp vụ khi cờ còn bật; chỉ profile/đổi mật khẩu/logout và layout dùng `allowPasswordChange`. Actor trong transaction cũng kiểm tra, không chỉ dựa vào JWT/middleware. Đổi thành công mới vào hệ thống.
- Admin reset phải thu hồi phiên cũ. Tự đổi mật khẩu phải xác minh mật khẩu hiện tại, nhập lại khớp và đủ độ dài; cho phép mật khẩu mới trùng mật khẩu hiện tại, kể cả mật khẩu tạm; chỉ sau khi lưu thành công mới tăng phiên bản phiên, tắt cờ bắt buộc và cấp cookie mới cho phiên hiện tại. Phiên cũ hết hiệu lực; mật khẩu và phiên của tài khoản khác cùng người giữ nguyên.

- ERP duy trì đăng nhập qua các lần đóng và mở trình duyệt. Khi người dùng mở ERP hoặc giữ ERP ở tab đang hiển thị, hệ thống tự gia hạn phiên còn hợp lệ. Đăng xuất xóa phiên tại trình duyệt đó. Khóa tài khoản, nghỉ việc, đổi chủ tài khoản hoặc đổi/đặt lại mật khẩu làm phiên cũ mất hiệu lực. Sửa tên hiển thị hoặc cập nhật vai trò áp dụng ở lần kiểm tra quyền tiếp theo.

## Profile và ảnh đại diện

- Action lấy người/tài khoản/công ty từ phiên, không nhận ID chủ hồ sơ từ client. Đối với hồ sơ nhân sự, chỉ tự sửa liên hệ (điện thoại/email/địa chỉ) và ảnh; không sửa dữ liệu HR khác, cơ cấu, trạng thái hay quyền. Cài đặt AI của tài khoản được quản lý riêng bên dưới. Không trả ghi chú HR hoặc metadata nhập liệu.
- Tài khoản hệ thống không gắn nhân sự vẫn đổi mật khẩu được; không tạo người giả hoặc cho tự gắn tài khoản sang người khác. Tài khoản khóa/người LEFT bị chặn theo rule HR.
- Người dùng chọn ảnh JPEG/PNG/WebP. Trình duyệt cắt vuông từ tâm và thu nhỏ về tối đa 512 × 512 trước khi gửi. Server Action giới hạn bản gửi ở 2 MiB và 16 triệu pixel, kiểm tra lại bằng sharp, lưu WebP riêng tư với tên do máy chủ sinh và bỏ metadata. Không nhận URL tùy ý. Chỉ bỏ ảnh cũ sau commit, dọn ảnh mới khi rollback.
- GET `/media/avatar/[file]` chỉ đọc ảnh: phiên hợp lệ và chủ ảnh hoặc HR VIEW cùng công ty; khi buộc đổi mật khẩu chỉ đọc ảnh của mình, không cache công khai. Mutation vẫn dùng Server Action.

- Profile có hộp “Cài đặt trợ lý AI”: tài khoản tự sửa bối cảnh/cách trả lời (tối đa 2.000 ký tự), xóa về mặc định, lưu có phiên bản và audit không chứa nội dung. Áp dụng từ lượt chat kế tiếp; không cấp quyền AI, không tự lưu thông tin rút ra từ chat. Thiết kế và kiểm thử do [plan AI](../../docs/plans/AI-ASSISTANT-CHECKLIST.md#lịch-sử-bối-cảnh-chat-và-cá-nhân-hóa--triển-khai-16112026) sở hữu.

## Dashboard và điều hướng cá nhân

- Dashboard là bàn làm việc của người đăng nhập, không mặc định dùng thống kê HR toàn công ty. Số đếm và danh sách cùng phạm vi quyền, đếm trên toàn bộ tập phù hợp, độc lập giới hạn 200 dòng của workspace; danh sách cá nhân phân trang 10 hồ sơ.
- **Chờ tôi duyệt** hiển thị một dòng cho mỗi hồ sơ Quy trình, Hợp đồng hoặc ĐNTT đang đến lượt duyệt của tài khoản. ĐNTT dùng cùng điều kiện về công ty, người lập, phòng và quyền tại bước hiện hành như trong Tài chính. ĐNTT trả bổ sung về **Cần tôi xử lý** của người lập.
- **Tổng hợp** mở ở **Cần tôi xử lý**. Mỗi dòng dẫn đến một ticket, một hồ sơ có bước đến lượt hoặc một việc chưa xong của kế hoạch có hiệu lực được giao đúng nhân sự. Việc kế hoạch ở góc nhìn này yêu cầu tài khoản có quyền xem và cập nhật. Các thẻ **Việc quá hạn** và **Việc đến hạn** lọc từ Việc cần làm theo giờ Việt Nam. Việc đến hạn chỉ tính phần còn lại của hôm nay.
- **Việc khởi tạo** gồm phiếu giao việc, quy trình, hợp đồng và ĐNTT do mình gửi còn mở. **Việc đã hoàn thành** gồm kết quả thành công liên quan đến mình trong 30 ngày, kể cả việc kế hoạch được giao. **Đã kết thúc** bao gồm cả phiếu hoặc quy trình bị từ chối, hủy. Giữ quyền và phạm vi đọc của từng phân hệ.
- [Tiến độ theo bước](../../docs/THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md#tien-do-hop-viec) chia đều theo số bước nghiệp vụ. Trả về bước nào thì tính lại từ bước đó. Giữ các nhánh khác còn hiệu lực, mỗi bước chỉ tính một lần. Nếu chưa biết tổng số bước, bị hủy hoặc bị từ chối kết thúc thì chỉ hiện trạng thái.
- **Tất cả** gộp Cần tôi xử lý, Việc khởi tạo và Đã kết thúc. Mỗi mục chỉ xuất hiện một lần theo loại nguồn và ID. Nếu mình vừa gửi vừa đến lượt xử lý thì ưu tiên hiển thị tác vụ cần làm.
- Giữ nháp quy trình riêng. **Điều phối** chỉ mở theo quyền quản lý và phạm vi của phân hệ. Mỗi dòng mở hồ sơ gốc. Quy tắc ưu tiên hạn và dữ liệu nguồn tại [thiết kế bàn làm việc](../../docs/THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md#5-dashboard-là-bàn-làm-việc-của-chính-người-dùng).
- Bàn làm việc mở **Tổng hợp** mặc định, tiếp theo là **Trợ lý AI** và **Lịch cá nhân**. Chỉ hiện Trợ lý AI khi tài khoản được dùng.
- **Tổng hợp** có một hộp việc với cách xem mặc định là Danh sách. Có thể nhóm theo phân hệ, thời hạn hoặc tác vụ khi phù hợp với góc nhìn. Chỉ số, biểu đồ và lịch hạn dùng tập việc cần xử lý, kể cả việc ngoài trang đầu. Nhãn tác vụ, chú thích và lát biểu đồ dùng chung [màu theo tác vụ](../../src/components/layout/personal-desk.ts). Việc chờ duyệt đã nằm trong nhóm cần xử lý. Đổi cách xem hoặc chọn một dòng không tạo hay duyệt hồ sơ. Xem trước ngay bên cạnh danh sách hoặc trong hộp thoại trên màn hình hẹp. Thanh công cụ giữ ngày và nút tải lại. Bản nháp nằm trong **Bộ lọc**. Có thể giao việc từ **Lịch cá nhân** và **Công việc** theo quyền hiện hành.
- **Lịch cá nhân** xếp việc cần xử lý theo hạn tại Việt Nam, tách riêng việc chưa có hạn. Việc có hạn đã qua trong ngày chỉ tính vào **Quá hạn** khi thống kê. Hạn chỉ có ngày của Kế hoạch năm tính đến hết ngày đó.
- Chuyển tab, bộ lọc hoặc trang giữ hội thoại và bản nhập. URL giữ tab đang xem và các tham số hợp lệ để quay lại từ hồ sơ. Liên kết cũ của Đến lượt tôi, Tổng quan và Hộp việc mở **Tổng hợp** theo góc nhìn được phép. Liên kết Hỏi nhanh cũ mở Trợ lý AI nếu có quyền. Chưa lưu tùy chọn tab mặc định theo tài khoản. Xem [bảng điều hướng](../../docs/plans/PROFILE-DASHBOARD-CHECKLIST.md#đến-lượt-tôi-trên-bàn-làm-việc).
- Chuông chung hiển thị thông báo Công việc, Quy trình, Kế hoạch năm, Hợp đồng và ĐNTT theo quyền của tài khoản. Dữ liệu quy trình đọc ở máy chủ theo quyền hiện hành. Không hiện tìm kiếm hoặc chuông chưa có chức năng.
- Chuông có **Tất cả** và ba [nhóm việc đang chờ](../../docs/plans/NOTIFICATION-MANAGEMENT-CHECKLIST.md#loc-chuong) theo trách nhiệm hiện tại. **Sắp đến hạn** chỉ áp dụng cho Hợp đồng. **Quá hạn** theo hạn xử lý đã qua. **Việc mới** gồm các việc còn lại đang đến lượt, kể cả tin đã đọc. Mỗi nhóm mở đúng ticket, hồ sơ quy trình, kế hoạch, mục kế hoạch, hợp đồng hoặc phiếu ĐNTT.

## Thông báo theo tài khoản cho mọi phân hệ

[Plan Quản lý thông báo](../../docs/plans/NOTIFICATION-MANAGEMENT-CHECKLIST.md) phân biệt chuông đang dùng với các đề xuất về cài đặt, nhắc hạn và kênh nhận trên thiết bị.

- Âm báo của chuông chung mặc định bật khi tài khoản chưa có lựa chọn trên trình duyệt đó. Giữ lựa chọn bật hoặc tắt của từng tài khoản. Chỉ phát âm khi có tin mới, không phát lại tin cũ khi mở ERP.
- Khi thiết kế hoặc sửa tính năng, xác định sự kiện nào khiến người dùng cần hành động hoặc cần biết kết quả. Với mỗi sự kiện đó, ghi rõ trong plan phân hệ ai nhận và mở hồ sơ nào, rồi gửi thông báo vào chuông chung cạnh tài khoản. Thông báo lưu thành công trên form chỉ phản hồi cho người vừa bấm.
- Máy chủ xác định người nhận theo quan hệ với hồ sơ và quyền trong công ty. Ví dụ, giao việc báo người được giao, đến bước duyệt báo người có trách nhiệm duyệt, trả kết quả báo người yêu cầu. Tự giao đích danh vẫn báo cho chính tài khoản được giao. Khi nhiều vai trò cùng trỏ đến một tài khoản, tài khoản đó nhận một lần cho sự kiện.
- Chỉ phát thông báo khi sự kiện nghiệp vụ đã được ghi nhận. Gửi lại cùng yêu cầu không tạo thêm thông báo. Cùng một sự kiện đi từ form hay từ chat dùng chung quy tắc nhận.
- Nội dung cho biết việc gì vừa xảy ra hoặc đang chờ người nhận làm gì. Trạng thái đã đọc thuộc từng tài khoản. Khi hiển thị nội dung hoặc mở liên kết, kiểm tra quyền hiện tại đối với hồ sơ nguồn.
