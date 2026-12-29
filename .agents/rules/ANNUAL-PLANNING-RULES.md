# Kế hoạch năm MVP

Bản dùng thử áp dụng nguyên tắc [Simple is the best](../../AGENTS.md#simple-is-the-best). [Đặc tả, thiết kế DB và kiểm chứng](../../docs/plans/ANNUAL-PLANNING-CHECKLIST.md)

## Lập và duyệt kế hoạch

- Mỗi công ty, phòng và năm có một kế hoạch. Trưởng phòng có quyền quản lý nhập tay từng mục ở bản Nháp, sắp xếp nhóm và việc, thêm đầu ra, giải pháp, điều kiện, thời gian, điểm và người dự kiến thực hiện.
- Ở bản Nháp, trưởng phòng có thể dùng **AI gợi ý hạng mục** theo mục tiêu của phòng, hoặc yêu cầu AI chia việc ngay khi nhập một đầu việc. Một mục tiêu cụ thể có thể tạo một đề xuất giữ đúng đối tượng và số lượng. Hạng mục đề xuất nằm ở cấp đầu, dưới nhóm hoặc dưới công việc đang có mục con. AI gợi ý tối đa một cấp việc con, kèm đầu ra và trọng số theo khối lượng tương đối. Việc nhỏ có thể giữ nguyên một dòng. Trưởng phòng chọn, sửa và lưu cha cùng các con trong một lần xác nhận.
- Bảng kế hoạch thể hiện các tháng đã ghi trên cùng trục 12 tháng. Trong biểu mẫu, người dùng có thể chọn các tháng rời nhau. Khi lập hoặc đổi lịch, những tháng của việc con phải nằm trong các tháng đã xác định ở cấp cha. Thu hẹp lịch cha phải bao phủ các tháng của việc con đang dùng. Lịch nguồn dạng chữ được giữ khi sửa nội dung khác. Hạn ngày là mốc riêng.
- Trình khi có ít nhất một việc và có tài khoản đủ quyền duyệt. Trong trạng thái Chờ duyệt, giám đốc được cấp quyền đọc bản trình, duyệt hoặc trả kèm lý do. Gửi lại đi qua cùng quy trình. Người trình có quyền duyệt được quyết định ở một lượt riêng, kể cả khi phòng chỉ có một người.
- Trong lúc chờ duyệt, người quản lý phòng vẫn thấy các nút thêm, sửa và gỡ áp dụng cho mục đó ở trạng thái khóa. Bảng kế hoạch và chi tiết mục đều hiển thị lý do. Khi kế hoạch trở về Nháp, người quản lý được chỉnh sửa lại.
- Trên tổng quan, bản nháp và bản chờ duyệt thể hiện bước lập kế hoạch. Khi kế hoạch có hiệu lực, mỗi đầu việc chính trong phạm vi người xem được tính một lần. Việc cha còn mở được tính là đang làm khi chính nó hoặc việc con trong nhánh đã bắt đầu. Cha chỉ được tính là hoàn thành khi trạng thái của cha đã chuyển sang Hoàn thành. Phân biệt việc chưa có cập nhật với việc đã báo chưa bắt đầu.
- Trong tổng quan từng kế hoạch, chỉ đếm các việc còn hiển thị theo quyền. Mỗi việc thuộc nhóm gần nhất và xuất hiện ở từng tháng ghi trên chính việc đó. Thống kê lịch và kết quả chỉ tính các việc được xem chi tiết. Giữ riêng đầu ra dự kiến, kết quả đã báo và trạng thái hoàn thành. Chỉ xem lịch hoặc đối chiếu nguồn không làm thay đổi trạng thái kế hoạch.
- Chỉ sau khi giám đốc duyệt thì kế hoạch mới có hiệu lực, hiện việc trong các danh sách vận hành và thông báo giao việc tới người nhận. Bản gốc đã duyệt được bảo toàn. Phân công, cập nhật kết quả và chia thêm việc triển khai vẫn được phép theo quyền.
- Khi kế hoạch có hiệu lực, trưởng phòng có thể chọn người ở ngay dòng việc và bấm **Lưu**. Giao lại hoặc bỏ giao dùng cùng quy tắc quyền, lịch sử và hàng đợi như phân công trong chi tiết mục.
- Trên tổng quan năm, người quản lý hoặc xét duyệt thấy các bản chờ duyệt trong phạm vi được xem. Với các việc có hiệu lực còn mở, tổng quan theo dõi việc có hạn cụ thể trước ngày hiện tại ở Việt Nam và việc có ghi vướng mắc. Chọn số liệu mở được danh sách và mục nguồn theo quyền của tài khoản.
- Dùng quyền của công ty, người phụ trách phòng và nhân sự hiện hành. Người đọc toàn công ty chỉ được xem các bản có hiệu lực, ngoại trừ phạm vi quản lý/duyệt đã được cấp riêng. Không tự gán vai trò, lấy chữ ký để gán người hoặc tạo phòng ban từ nhóm công việc.

## Việc cha, việc con và điểm

- Mỗi việc có tối đa một người chịu trách nhiệm. Việc đang chờ người làm hoặc cần giao lại hiện tại Việc phòng ban. Việc đã giao hiện ở Công việc của tôi của người đó. Bàn làm việc cũng hiện việc chưa xong khi người nhận có quyền cập nhật. Các danh sách và chuông dẫn tới cùng mục gốc. Menu **Kế hoạch năm** mở trang lập và duyệt kế hoạch.
- Người nhận có thể chia việc mình phụ trách thành nhiều việc con, tự nhận hoặc để trưởng phòng phân công. Hoàn thành phải ghi kết quả, mở lại phải ghi lý do. Trạng thái chưa cập nhật khác chưa thực hiện. Đầu ra kế hoạch và kết quả thực tế là hai trường riêng.
- Trên lịch chi tiết của kế hoạch có hiệu lực, người có quyền xem đầy đủ một việc thấy lịch dự kiến và thời gian thực hiện trên cùng trục tháng. Mỗi lần chuyển sang **Đang thực hiện** bắt đầu một đoạn, kéo đến ngày hiện tại theo giờ Việt Nam hoặc dừng vào ngày đổi trạng thái. Mở lại bắt đầu đoạn mới. Nếu chỉ có ngày báo xong, hiển thị một dấu tại ngày đó. Phần kéo dài sau ngày hạn cụ thể hiển thị màu đỏ. Số việc con hoàn thành phản ánh kết quả riêng.
- Điểm nguồn đọc từ tài liệu, điểm phân bổ do quản lý xác nhận. Khi tạo một đầu việc cùng việc con, AI đề xuất trọng số. Trưởng phòng xác nhận quỹ của cha và ERP tự chia đúng quỹ đó giữa các con được chọn. Khi chưa có quỹ, chỉ hiển thị tỷ lệ dự kiến và lưu các việc chưa có điểm. Sau khi lưu có thể giữ quỹ ở cha, chia đều hoặc điều chỉnh thủ công. Giữ đúng quỹ tới 0,01 điểm, bảo toàn điểm đã khóa và không cộng cả cha lẫn con vào tổng thành tích. Bản thử chưa chấm điểm thực đạt cá nhân.
- Cho phép chuyển mục 0 điểm sang cha khác khi thỏa điều kiện sửa, cấu trúc và lịch của cây. Với mục mang điểm dương, phải xử lý phần phân bổ trước nếu cha cũ hoặc cha mới có quỹ đã xác nhận.
- Trong chat, người dùng mở bản dự kiến, chọn và sửa gợi ý rồi xác nhận. Quyền tra kế hoạch, đọc lịch sử, giao việc, phân điểm và duyệt trùng với quyền trên trang kế hoạch. Cập nhật kết quả hoàn thành dùng luồng tiến độ hiện hành. Chỉ công nhận nghiệm thu khi có quyết định của đúng người có thẩm quyền trong luồng KH10.
- Mọi thao tác ghi cần kiểm quyền và phiên bản, đồng bộ lịch sử và thông báo ở server. Gửi lặp cùng yêu cầu chỉ có một kết quả. Khi mở thông báo, kiểm lại quyền xem và hành động hiện tại.

## Báo xong và nghiệm thu hạng mục năm

- Người phụ trách báo xong theo một trong hai căn cứ: đã hoàn thành các việc con thuộc phạm vi phải làm, hoặc đã hết kỳ theo dõi và người phụ trách xác nhận trong kỳ không có việc phát sinh cần xử lý. Đến hạn hay thiếu cập nhật đều chưa đủ để tự kết luận.
- Báo xong đưa hạng mục sang **Chờ Tổng giám đốc nghiệm thu** và gửi thông báo đến Tổng giám đốc. Duyệt thì hạng mục **Hoàn thành**. Trả bổ sung thì hạng mục trở lại **Đang thực hiện** cùng lý do để người phụ trách xử lý và trình lại.
- Trưởng phòng có thể chọn một mẫu quy trình đã phát hành của phòng cho nhóm hoặc việc trong bản nháp. Khi trình, lựa chọn được khóa. Sau duyệt, chi tiết mục hiển thị các hồ sơ đã gửi của cùng mã mẫu trong công ty và năm kế hoạch, kể cả từ phòng khác hoặc phiên bản trước. Chỉ người đủ quyền đọc toàn bộ mục và được xem hồ sơ gốc mới thấy hồ sơ đó. Tháng đề nghị cấp trên phiếu khởi tạo xác định năm báo cáo. Khi thiếu tháng hợp lệ, lấy năm gửi theo giờ Việt Nam.
- Việc và hồ sơ quy trình gắn hạng mục để thống kê giữ trạng thái riêng. Một hồ sơ đã hủy được tính một lần ở nhóm **Đã hủy**. Người đã làm có kết quả được ghi nhận theo nhân sự và phần đã thực hiện, kể cả khi bước kế tiếp bị dừng. Dùng lịch sử của hồ sơ gốc để tránh đếm lặp. [Quy tắc Quy trình](WORKFLOW-RULES.md)

## Dữ liệu thử và bước mở rộng

Đợt đầu dùng sheet `2026` của HCNS làm bản nháp. Giữ nguồn file/sheet/vùng ô, điểm và thời gian theo nguồn. Ngày hạn, người làm và kết quả cần xác nhận riêng. Các tệp khác tham khảo tại [báo cáo khảo sát](../../outputs/phan-tich-ke-hoach-20261201/bao-cao-phan-tich-ke-hoach.pdf). Thư viện tài liệu dùng bảng hiện có.

Đợt sau có thể thử AI chia tiếp một việc đã giao cho nhân viên, điều chỉnh điểm trên nhánh đang thực hiện, tóm tắt vướng mắc và khởi tạo hồ sơ Quy trình ngay từ việc. Ưu tiên người dùng chọn/sửa gợi ý, kiểm quyền và quỹ trước khi ghi. Phần mở rộng khác gồm giao quyền xuống bộ phận, kế hoạch điều chỉnh, chỉ tiêu công ty, định kỳ và KPI.
