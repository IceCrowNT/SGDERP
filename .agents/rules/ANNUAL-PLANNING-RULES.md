# Kế hoạch năm MVP

Bản dùng thử áp dụng nguyên tắc [Simple is the best](../../AGENTS.md#simple-is-the-best). [Đặc tả, thiết kế DB và kiểm chứng](../../docs/plans/ANNUAL-PLANNING-CHECKLIST.md)

## Lập và duyệt kế hoạch

- Mỗi công ty, phòng và năm có một kế hoạch. Trưởng phòng có quyền quản lý nhập tay từng mục ở bản Nháp, sắp xếp nhóm và việc, thêm đầu ra, giải pháp, điều kiện, thời gian, điểm và người dự kiến thực hiện.
- Ở bản Nháp, trưởng phòng có thể dùng **AI gợi ý hạng mục** theo mục tiêu của phòng, hoặc yêu cầu AI chia việc ngay khi nhập một đầu việc. AI gợi ý tối đa một cấp việc con, kèm đầu ra và trọng số theo khối lượng tương đối. Việc nhỏ có thể giữ nguyên một dòng. Trưởng phòng chọn, sửa và lưu cha cùng các con trong một lần xác nhận.
- Bảng kế hoạch thể hiện các tháng đã ghi trên cùng trục 12 tháng. Trong biểu mẫu, người dùng có thể chọn các tháng rời nhau. Khi lập hoặc đổi lịch, những tháng của việc con phải nằm trong các tháng đã xác định ở cấp cha. Thu hẹp lịch cha phải bao phủ các tháng của việc con đang dùng. Lịch nguồn dạng chữ được giữ khi sửa nội dung khác. Hạn ngày là mốc riêng.
- Trình khi có ít nhất một việc và có người duyệt độc lập. Trong trạng thái Chờ duyệt, giám đốc được cấp quyền đọc bản trình, duyệt hoặc trả kèm lý do. Gửi lại đi qua cùng quy trình. Người trình không tự duyệt hay trả lại bản mình bằng một tài khoản khác của cùng nhân sự.
- Trong lúc chờ duyệt, người quản lý phòng vẫn thấy các nút thêm, sửa và gỡ áp dụng cho mục đó ở trạng thái khóa. Bảng kế hoạch và chi tiết mục đều hiển thị lý do. Khi kế hoạch trở về Nháp, người quản lý được chỉnh sửa lại.
- Chỉ sau khi giám đốc duyệt thì kế hoạch mới có hiệu lực, hiện việc trong các danh sách vận hành và thông báo giao việc tới người nhận. Bản gốc đã duyệt được bảo toàn. Phân công, cập nhật kết quả và chia thêm việc triển khai vẫn được phép theo quyền.
- Khi kế hoạch có hiệu lực, trưởng phòng có thể chọn người ở ngay dòng việc và bấm **Lưu**. Giao lại hoặc bỏ giao dùng cùng quy tắc quyền, lịch sử và hàng đợi như phân công trong chi tiết mục.
- Trên tổng quan năm, người quản lý hoặc xét duyệt thấy các bản chờ duyệt trong phạm vi được xem. Với các việc có hiệu lực còn mở, tổng quan theo dõi việc có hạn cụ thể trước ngày hiện tại ở Việt Nam và việc có ghi vướng mắc. Chọn số liệu mở được danh sách và mục nguồn theo quyền của tài khoản.
- Dùng quyền của công ty, người phụ trách phòng và nhân sự hiện hành. Người đọc toàn công ty chỉ được xem các bản có hiệu lực, ngoại trừ phạm vi quản lý/duyệt đã được cấp riêng. Không tự gán vai trò, lấy chữ ký để gán người hoặc tạo phòng ban từ nhóm công việc.

## Việc cha, việc con và điểm

- Mỗi việc có tối đa một người chịu trách nhiệm. Việc đang chờ người làm hoặc cần giao lại hiện tại Việc phòng ban. Việc đã giao hiện ở Công việc của tôi của người đó. Bàn làm việc cũng hiện việc chưa xong khi người nhận có quyền cập nhật. Các danh sách và chuông dẫn tới cùng mục gốc. Menu **Kế hoạch năm** mở trang lập và duyệt kế hoạch.
- Người nhận có thể chia việc mình phụ trách thành nhiều việc con, tự nhận hoặc để trưởng phòng phân công. Hoàn thành phải ghi kết quả, mở lại phải ghi lý do. Trạng thái chưa cập nhật khác chưa thực hiện. Đầu ra kế hoạch và kết quả thực tế là hai trường riêng.
- Điểm nguồn đọc từ tài liệu, điểm phân bổ do quản lý xác nhận. Khi tạo một đầu việc cùng việc con, AI đề xuất trọng số. Trưởng phòng xác nhận quỹ của cha và ERP tự chia đúng quỹ đó giữa các con được chọn. Khi chưa có quỹ, chỉ hiển thị tỷ lệ dự kiến và lưu các việc chưa có điểm. Sau khi lưu có thể giữ quỹ ở cha, chia đều hoặc điều chỉnh thủ công. Giữ đúng quỹ tới 0,01 điểm, bảo toàn điểm đã khóa và không cộng cả cha lẫn con vào tổng thành tích. Bản thử chưa chấm điểm thực đạt cá nhân.
- Mọi thao tác ghi cần kiểm quyền và phiên bản, đồng bộ lịch sử và thông báo ở server. Gửi lặp cùng yêu cầu chỉ có một kết quả. Khi mở thông báo, kiểm lại quyền xem và hành động hiện tại.

## Báo xong và nghiệm thu hạng mục năm

- Người phụ trách báo xong theo một trong hai căn cứ: đã hoàn thành các việc con thuộc phạm vi phải làm, hoặc đã hết kỳ theo dõi và người phụ trách xác nhận trong kỳ không có việc phát sinh cần xử lý. Đến hạn hay thiếu cập nhật đều chưa đủ để tự kết luận.
- Báo xong đưa hạng mục sang **Chờ Tổng giám đốc nghiệm thu** và gửi thông báo đến Tổng giám đốc. Duyệt thì hạng mục **Hoàn thành**. Trả bổ sung thì hạng mục trở lại **Đang thực hiện** cùng lý do để người phụ trách xử lý và trình lại.
- Việc và hồ sơ quy trình gắn hạng mục để thống kê giữ trạng thái riêng. Một hồ sơ đã hủy được tính một lần ở nhóm **Đã hủy**. Người đã làm có kết quả được ghi nhận theo nhân sự và phần đã thực hiện, kể cả khi bước kế tiếp bị dừng. Dùng lịch sử của hồ sơ gốc để tránh đếm lặp. [Quy tắc Quy trình](WORKFLOW-RULES.md)

## Dữ liệu thử và bước mở rộng

Đợt đầu dùng sheet `2026` của HCNS làm bản nháp. Giữ nguồn file/sheet/vùng ô, điểm và thời gian theo nguồn. Ngày hạn, người làm và kết quả cần xác nhận riêng. Các tệp khác tham khảo tại [báo cáo khảo sát](../../outputs/phan-tich-ke-hoach-20261201/bao-cao-phan-tich-ke-hoach.pdf). Thư viện tài liệu dùng bảng hiện có.

Đợt sau có thể thử AI chia tiếp một việc đã giao cho nhân viên, điều chỉnh điểm trên nhánh đang thực hiện, tóm tắt vướng mắc và liên kết một mẫu Quy trình. Ưu tiên người dùng chọn/sửa gợi ý, kiểm quyền và quỹ trước khi ghi. Phần mở rộng khác gồm giao quyền xuống bộ phận, kế hoạch điều chỉnh, chỉ tiêu công ty, định kỳ và KPI.
