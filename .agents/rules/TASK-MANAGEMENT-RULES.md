# Công việc và phiếu giao việc

Phạm vi: phiếu giao việc tạo từ Bàn làm việc hoặc phân hệ Công việc, nhận việc cá nhân/phòng, báo xong và nghiệm thu. **Đã có bản thử nghiệm, chưa nghiệm thu vận hành.** Đặc tả, quyết định áp dụng, DB, quyền và tiến độ do [plan công việc](../../docs/plans/TASK-MANAGEMENT-CHECKLIST.md) sở hữu. Đọc cả phần A và B trước sửa mã.

Mục **Công việc** mở tổng quan. Danh sách cá nhân và phòng ban cho chọn nguồn phiếu giao việc hoặc việc từ kế hoạch theo quyền. Việc từ kế hoạch mở đúng hạng mục gốc. Cách tổ chức menu và Bàn làm việc nằm trong [plan điều hướng](../../docs/plans/INFORMATION-ARCHITECTURE-CHECKLIST.md).

## Trình bày trực quan

Áp dụng cho mọi luồng Công việc khi lập hoặc sửa plan, thiết kế màn hình và tiêu chí nghiệm thu. Dùng cùng tên bước trong sơ đồ, giao diện và lịch sử. Khi trọng tâm là bàn giao giữa người yêu cầu, quản lý phòng, người thực hiện và người nghiệm thu, ưu tiên vẽ mỗi vai trò một làn trong plan.

| Người đọc cần biết | Trong plan và thiết kế | Trên giao diện |
| --- | --- | --- |
| Việc đi đâu sau mỗi quyết định? | Vẽ luồng từ gửi đến kết thúc. Ghi điều kiện trên nhánh phân công, bàn giao, từ chối và nghiệm thu. | Dưới tên việc, đánh dấu bước hiện tại và người đang đến lượt. Khi trả bổ sung, hiện lý do. |
| Ai được làm gì ở bước này? | Dùng bảng bước, người có quyền, hành động và kết quả. Đặt ngoại lệ ít gặp cạnh sơ đồ. | Hiện hành động theo quyền và trạng thái thực tế. |
| Khi vào phân hệ, việc nào cần chú ý? | Dùng chỉ số theo lượt xử lý cá nhân và phạm vi phòng được giao điều phối. | Mỗi ô hoặc thanh mở danh sách có cùng điều kiện đếm. Bảng ưu tiên cho mở chi tiết và quay về tổng quan. |
| Phòng đang giữ việc nào? Ai đã xử lý? | Dùng bảng trạng thái cho hàng đợi, biểu đồ thanh cho số lượng và dòng thời gian cho sự kiện. | Bấm thẻ để mở việc, bấm **Xem đủ** ở cột còn việc hoặc bấm thanh để tra danh sách tương ứng. Mở lịch sử để xem người, giờ và lý do. |

Dùng nhãn tiếng Việt và đối chiếu với [chuẩn trực quan chung](FRONTEND-RULES.md#2-trình-bày-trực-quan). Khi nghiệm thu ticket đã báo xong, người xem phải nhận ra đang chờ ai ngay dưới tên việc. Người có quyền nghiệm thu thấy hành động chấp nhận hoặc yêu cầu bổ sung. Khi đổi luồng, cập nhật sơ đồ, bảng và ca kiểm thử liên quan trong cùng lần sửa. Dùng [luồng Công việc trong plan](../../docs/plans/TASK-MANAGEMENT-CHECKLIST.md#a4-tình-huống-sử-dụng) làm nguồn đối chiếu.

## Nguyên tắc nghiệp vụ

- Ưu tiên công việc; báo cáo tuần, Excel và công việc định kỳ tự sinh nằm ngoài bản đầu. Không dùng dữ liệu báo cáo tuần hoặc `cong_viec_ai` thay công việc nhân sự.
- Gửi tới người thì xác định phòng từ HR phía server; gửi tới phòng phải thể hiện rõ ai được thông báo và ai đã nhận. Hạng mục IT không mặc nhiên là phòng IT.
- Người yêu cầu và người thao tác phải được xác thực; chưa hỗ trợ gửi thay. Quản lý hiệu lực theo [HR](HR-RULES.md): chỉ định riêng trước, sau đó người phụ trách phòng; trưởng phòng tìm người phụ trách khác mình ở cấp trên. Nguồn thiếu/không hợp lệ phải báo rõ; không tự ghi ngược quan hệ vào HR.
- Form giao việc gồm tiêu đề, nội dung, người/phòng nhận, lựa chọn nghiệm thu, yêu cầu ảnh và hạn hoàn thành. Máy chủ ghi giờ bắt đầu cùng lúc tạo phiếu thành công, giữ mốc này khi sửa hoặc gửi lại. Hạn hoàn thành tùy chọn, mặc định null. Thời điểm báo xong, nghiệm thu và đóng là các mốc riêng; không lấy ngày nghiệm thu thay ngày hoàn thành.
- Bằng chứng và lịch sử có cùng phạm vi bảo vệ với đầu việc. Mọi thay đổi đã lưu phải có người làm, thời gian và hành động/nội dung thay đổi; thông báo và đường dẫn tệp không cấp quyền mới.
- Gửi cả phòng: thông báo mọi thành viên hoạt động có tài khoản và VIEW, cảnh báo phần chưa có tài khoản/quyền. Việc treo tại hàng đợi; người phụ trách phòng có VIEW + MANAGE giao nhân viên rồi nhân viên xác nhận. Không cho cá nhân tự tranh nhận. Bảng trạng thái dùng đúng phạm vi xem việc. Biểu đồ theo nhân viên và danh sách mở từ biểu đồ chỉ dành cho người có MANAGE trong phòng mình phụ trách (CV16).
- Công việc lưu người quản lý tại lúc tạo/giao/nhận; thay HR không tự cập nhật việc cũ. Khi nhận việc, xác định lại quản lý bên hỗ trợ theo cơ cấu hiện hành và ghi lịch sử. Chỉ head phòng gốc thực sự mới có thể không có cấp trên; chế độ Quản lý nghiệm thu luôn cần người cụ thể có ACCEPT. Người yêu cầu có ACCEPT và được chỉ định nghiệm thu được xử lý cả việc tự giao và việc được phân công hoặc bàn giao lại cho mình. Báo xong và nghiệm thu là hai thao tác riêng. Các việc khác cần người nghiệm thu độc lập với người làm. Khi đổi người nghiệm thu, chỉ chọn người yêu cầu hoặc quản lý hiệu lực bên yêu cầu và bảo toàn yêu cầu nghiệm thu bắt buộc. Chi tiết tại A.5/DB.9 của plan; chưa tự cấp grant pilot.
- Sau khi giao, đóng form trên trang chi tiết và hiển thị người đang chờ nhận. Trong lúc chờ, trưởng phòng có thể chọn **Đổi người nhận** trong menu, chọn người khác cùng phòng và ghi lý do. Khi yêu cầu bị từ chối, **Phân công lại** là thao tác chính.
- Điều phối có MANAGE trong phòng được bàn giao việc đang làm/cần bổ sung cho người đủ điều kiện cùng phòng, có lý do; người mới phải nhận lại. Giữ lịch sử/tệp/vòng báo xong. Chờ nhận lại vẫn cho người yêu cầu sửa nội dung có audit; không bàn giao khi đang chờ nghiệm thu hoặc đã đóng.
- Người giao có thể chọn **Yêu cầu ảnh khi báo xong** cho việc cần nghiệm thu. Mỗi lần báo xong, kể cả sau khi trả bổ sung, người thực hiện phải chọn ít nhất một ảnh kết quả JPEG/PNG của mình chưa gửi. Cho phép chụp bằng camera hoặc chọn ảnh có sẵn. Tệp mô tả lúc giao việc và ảnh đã gửi ở vòng trước chỉ dùng tham khảo. Người nghiệm thu mở ảnh ngay trong hồ sơ theo quyền xem việc.
- Khi đến lượt nhận việc, phân công, bổ sung hoặc nghiệm thu, báo cho tài khoản chịu trách nhiệm kể cả khi chính họ vừa thực hiện bước trước. Từ chối yêu cầu phải báo cho người phụ trách phòng hỗ trợ có quyền phân công lại. Người theo dõi nhận cập nhật trạng thái. Tệp bằng chứng được thông báo cùng lần báo xong.
- Chuyển đích, bàn giao hoặc đổi người quản lý/nghiệm thu báo cả người mới và người vừa rời vai trò còn tài khoản hợp lệ. Chuông kiểm tra quyền xem việc trước khi hiển thị tiêu đề, người thao tác và hành động.

Chuông gộp các sự kiện theo công việc. [Bộ lọc chuông](../../docs/plans/NOTIFICATION-MANAGEMENT-CHECKLIST.md#loc-chuong) dùng trạng thái và quyền hiện tại của người xem. Phiếu chờ nhận, đang thực hiện hoặc cần bổ sung chuyển từ Việc mới sang Quá hạn khi vượt hạn hoàn thành. Mở việc từ chuông trên tab Trợ lý AI phải giữ hội thoại đang đọc.

## Ticket qua trợ lý AI

- AI tra đích nhận cùng công ty theo tên/mã/chức danh/tên viết tắt; IT không mặc nhiên là tên phòng, nơi cần hỗ trợ không mặc nhiên là bên tiếp nhận. Nhiều đích thì hiển thị để chọn; đích chưa đủ điều kiện phải có lý do; không yêu cầu người dùng tự tìm tên ở màn hình khác. Sau đó soạn nháp; người dùng xem/sửa form và bấm **Gửi phiếu giao việc**. Không tạo đầu việc hoặc thông báo chỉ bằng tool call; dùng action tạo chung, không cho AI gửi thay.
- Khi cần chọn cách nghiệm thu, hiển thị các phương án hợp lệ bằng nút ngay dưới câu hỏi. Nút mở đúng nháp với lựa chọn đã điền để người dùng kiểm tra trước khi gửi.
- Tra đích nhận và lập yêu cầu mới cần VIEW + CREATE. Tra hồ sơ công việc đã có cần VIEW và phạm vi xem trên từng việc. Tác vụ LOOKUP chỉ cho tra cứu. Bản nháp và nguồn được kiểm tra khi đọc lại chat, xác nhận kiểm tra lại quản lý/đích/quyền. Không tự cấp grant.
- Từ hội thoại có thể xem tiến độ, lịch sử và chuẩn bị thao tác cho một việc cụ thể. Hiển thị đúng hồ sơ trong khung chi tiết để người dùng kiểm tra và xác nhận. Kiểm tra lại quyền, vai trò trên việc và trạng thái khi ghi. Mở lại nháp đã gửi phải dẫn tới ticket hiện có theo request ID. Hạn mặc định để trống. Giờ bắt đầu do máy chủ ghi khi gửi phiếu; AI không tự bỏ nghiệm thu, không tự mang tệp chat sang bằng chứng. Thiết kế và giới hạn theo [B.9 của plan](../../docs/plans/TASK-MANAGEMENT-CHECKLIST.md#b9-ticket-hỗ-trợ-qua-ai-và-tinh-gọn-thao-tác--23112026).

## Ranh giới và tài liệu liên quan

Tuân thủ chuẩn [Backend](BACKEND-RULES.md), [Database](DATABASE-RULES.md), [Frontend](FRONTEND-RULES.md) và [phân quyền](ROLE-MANAGEMENT-RULES.md). Dữ liệu quản lý trực tiếp thuộc [HR](HR-RULES.md); hồ sơ nhiều bước và xuất vật tư theo [workflow](WORKFLOW-RULES.md); điểm vào cá nhân theo [dashboard](PROFILE-DASHBOARD-RULES.md). Không tạo đồng thời ticket và hồ sơ workflow độc lập cho cùng một yêu cầu nếu chưa có thiết kế tích hợp được duyệt.
