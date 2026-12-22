# QUY CHUẨN FRONTEND VÀ TRÌNH BÀY GIAO DIỆN

Chuẩn kỹ thuật và trình bày dùng chung cho toàn dự án. Không lưu bố cục, dữ liệu, quyền hoặc cấu hình riêng của một tính năng tại đây. Nghiệp vụ riêng đọc theo [AGENTS.md](../../AGENTS.md); tiến độ/kết quả thuộc plan tương ứng.

## 1. Nhận diện và thành phần dùng chung

- Dùng Tailwind CSS và theme tokens trong `src/app/globals.css` làm nguồn giá trị màu: `primary` cho hành động/nhấn thương hiệu, `accent` cho điểm nhấn phụ, `background/card/muted/foreground/border` cho nền/chữ/viền. Kiểm tra cả chế độ sáng và tối.
- Không hardcode màu HEX trong JSX, không inline màu hoặc tạo class CSS riêng thay cho utility. Dùng `cn()` khi ghép/mở rộng class để tránh xung đột.
- Thành phần cơ bản (Button, Input, Select, Dialog, Checkbox, Tabs…) dùng từ `@/components/ui/`; không tạo bản thô `<input>/<select>/<button>` trong màn hình nghiệp vụ. Nội dung, bảng và sơ đồ dùng cấu trúc HTML/SVG có ngữ nghĩa phù hợp.
- Card/panel/dialog dùng viền mềm và bo góc nhất quán; header/navbar có thể dùng nền mờ theo theme. Tương tác có focus rõ và chuyển trạng thái mượt (`transition-all duration-200`); không để hiệu ứng cản thao tác.

Trong nhóm thao tác nghiệp vụ, chọn màu theo kết quả của hành động. Xanh lá biểu thị chấp thuận hoặc hoàn tất, xanh dương biểu thị chuyển tiếp hoặc bàn giao, hổ phách biểu thị yêu cầu sửa hoặc bổ sung, đỏ biểu thị từ chối hoặc chấm dứt, trung tính dùng cho thao tác phụ và thoát. Mỗi nhóm có tối đa một nút nhấn mạnh. Hành động chấm dứt dùng mức nhấn nhẹ ở màn hình xử lý và nền đỏ tại bước xác nhận cuối. Nút có nhãn mô tả kết quả. Màu lấy từ theme dùng chung và phải bảo đảm độ tương phản ở cả chế độ sáng và tối.

## 2. Trình bày trực quan

Chọn cách xem chính theo câu hỏi người dùng cần trả lời. Giữ nhãn ngắn nếu người dùng chỉ cần đọc một giá trị.

| Người dùng cần biết gì? | Cách hiển thị ưu tiên |
| --- | --- |
| Hồ sơ đang ở đâu, đến lượt ai? | Dải bước cho luồng thẳng. Làm nổi bước hiện tại, người phụ trách và hành động người xem có thể làm. |
| Ai bàn giao cho ai, điều kiện nào đổi hướng? | Sơ đồ luồng có nhãn trên nhánh rẽ. Ưu tiên chia làn theo vai trò khi có nhiều lần bàn giao. |
| Việc tập trung ở khâu nào? | Bảng nhóm hoặc cột theo trạng thái, có số lượng và các việc tương ứng. |
| Các hồ sơ khác nhau ở đâu, duyệt sẽ đổi gì? | Bảng đối chiếu cùng thuộc tính. Với một thay đổi dùng Trước → Sau, với nhiều thay đổi dùng bảng theo trường. |
| Nhóm nào nhiều hơn, số liệu thay đổi ra sao? | Biểu đồ thanh để so nhóm, biểu đồ đường để xem xu hướng theo thời gian. |
| Đối tượng thuộc nhánh nào? | Cây hoặc đường dẫn thể hiện quan hệ cha–con. |
| Ai đã làm gì, khi nào? | Dòng thời gian hoặc bảng lịch sử theo sự kiện đã ghi nhận. |

Sơ đồ trong plan mô tả các đường có thể đi và ghi trạng thái duyệt thiết kế. Trên hồ sơ thật, dùng định nghĩa nghiệp vụ và phiên bản áp dụng cho hồ sơ đó khi có phiên bản. Đánh dấu bước đã qua theo sự kiện hoặc mốc nghiệp vụ đã ghi. Khi luồng rẽ hoặc lặp, chỉ hiện phần trăm nếu nghiệp vụ có cách tính được xác định.

Đặt nút xử lý ngay trong vùng làm việc hiện tại để người dùng có thể thao tác khi sơ đồ đang thu gọn. Bấm một bước để xem chi tiết giữ nguyên trạng thái hồ sơ. Trên điện thoại hoặc khi dùng bàn phím, người dùng vẫn đọc được tên bước, người đến lượt và điều kiện chuyển qua nhãn hoặc danh sách bước.

- Chỉ dùng dữ liệu thật trong phạm vi người dùng được phép xem. Biểu đồ phải có nhãn, đơn vị, khoảng thời gian và thang đo phù hợp; không tạo số mẫu, tiến độ giả hoặc cộng nhóm chồng lấn. Phân biệt số 0, chưa có dữ liệu và không có quyền.
- Màu phải đi kèm chữ/biểu tượng, không là cách duy nhất biểu đạt trạng thái. Nút chỉ có icon cần tên truy cập; hình trang trí dùng `aria-hidden`, hình mang thông tin có mô tả. Bảng/sơ đồ phải đọc được bằng bàn phím và ở kích thước nhỏ.
- Hình ảnh phải giúp hiểu nội dung, không thêm trang trí làm loãng thông tin. Không hiện lối tắt, bộ lọc hoặc chỉ báo giả chưa có chức năng. Khi bấm vào số đếm hoặc thanh biểu đồ, danh sách mở ra phải chứa đúng các bản ghi tạo nên con số ấy, cùng quyền, bộ lọc và kỳ dữ liệu. Tính tổng trên toàn bộ kết quả, kể cả khi danh sách phân trang.
- Màn hình chính ưu tiên nội dung cần để quyết định và thao tác; hướng dẫn dài, mô tả phụ đưa vào phần mở rộng hoặc chi tiết. Không xếp nhiều khối giải thích trước danh sách làm việc.
- Chỉ hiển thị gợi ý khi giúp người dùng hiểu việc cần làm hoặc đưa ra quyết định. Nếu cần, viết một câu ngắn gọn. Bỏ các mô tả về cách hệ thống xử lý nội bộ và những giải thích lặp lại nội dung đã rõ trên giao diện. Giữ cảnh báo quan trọng, lý do bị chặn và cách xử lý.
- Chỉ hiển thị thông tin có ý nghĩa với người dùng. Mặc định ẩn ID nội bộ/khóa ngoại, phiên bản dữ liệu, tên bảng/trường, metadata đồng bộ và mô tả cơ chế dành cho hệ thống hoặc lập trình viên. Không đưa thông tin kỹ thuật lên bảng, thẻ, form, hướng dẫn hoặc thông báo chỉ vì DB có trường đó.
- Hiển thị tên dễ hiểu và đường dẫn/ngữ cảnh khi cần phân biệt đối tượng; form cho chọn tên, hệ thống lưu ID phía sau. Mã nghiệp vụ chỉ hiện khi phục vụ tra cứu, phân biệt, đối chiếu hoặc công việc thực tế; nếu chưa có giá trị sử dụng thì ẩn khỏi màn hình chính. Chi tiết kỹ thuật chỉ đặt ở màn hình hỗ trợ chuyên biệt khi có nhu cầu rõ ràng. Việc ẩn thông tin trên giao diện không thay đổi ID, liên kết hoặc dữ liệu lưu trong DB.
- Bố cục, số liệu và hành vi riêng của màn hình nằm trong rule/thiết kế tính năng, không bổ sung tại mục này.

## 3. Điều hướng, tải và phản hồi

- Điều hướng nội bộ dùng `next/link`, không dùng `<a>` gây tải lại trang. Liên kết ngoài/tải file có hành vi phù hợp riêng; không ép dùng router nội bộ cho mọi URL.
- Mutation nội bộ qua Server Actions theo [rule Backend](BACKEND-RULES.md), cập nhật giao diện không tải lại toàn trang.
- Tải dữ liệu dùng Skeleton; submit có pending/spinner và chặn gửi lặp. Phản hồi kết quả bằng sonner/toast, kết hợp lỗi tại field khi cần. Trạng thái trống và lỗi phải có lời giải thích, thao tác phù hợp.
- Thao tác bị chặn phải có lý do đọc được và bước xử lý nếu có. Không chỉ làm mờ nút hoặc dựa vào tooltip rê chuột; hướng dẫn phải dùng được trên điện thoại và bàn phím.

## 4. Responsive và khả năng sử dụng

- Mobile-first, độ rộng co giãn; không có phần tử cố định gây tràn ngang toàn trang. Sidebar cố định trên desktop `lg:`, thu vào menu/Sheet ở màn hình nhỏ.
- Bảng trên mobile ưu tiên thẻ nếu vẫn giữ được ngữ nghĩa; khi cần bảng dùng vùng cuộn ngang có kiểm soát. Sơ đồ/biểu đồ rộng cần cách xem phù hợp, không buộc toàn trang cuộn ngang.
- Form một cột trên điện thoại, tăng cột khi đủ chỗ. Dialog khoảng `w-[95vw]`, `max-h-[85vh] overflow-y-auto`; nút lưu phải tiếp cận được khi mở bàn phím.
- Nút/icon thao tác trên mobile tối thiểu 40×40px; input dùng cỡ chữ dễ đọc, ưu tiên `text-base` trên mobile. Không coi `text-sm` 14px là bảo đảm tránh trình duyệt tự zoom.
- Kiểm tra chữ dài, dữ liệu trống, trạng thái tải/lỗi, sáng/tối, focus và thao tác bàn phím; không chỉ xem một ảnh desktop có dữ liệu mẫu.

## 5. Quyền và Server/Client Components

- Chỉ hiện menu/nút khi có quyền hành động tương ứng. Quyền do server xác định; ẩn nút không thay kiểm tra server. Người truy cập trực tiếp khi thiếu quyền nhận thông báo/chuyển hướng phù hợp.
- Không suy quyền từ tên role/chức vụ hoặc gom mọi thao tác thành MANAGE. Ma trận nghiệp vụ và luồng cấp quyền theo [rule phân quyền](ROLE-MANAGEMENT-RULES.md) và rule phân hệ.
- Page/layout là Server Components. Chỉ dùng `"use client"` ở component con cần state/effect/sự kiện trình duyệt; không đặt ở page. Đọc tài liệu Next.js cục bộ trước khi đổi mã theo `AGENTS.md`.

## 6. Form, trường bắt buộc và validation

- Form nghiệp vụ dùng React Hook Form + Zod Resolver. Dùng chung schema với server; lỗi field hiển thị qua `FormMessage`.
- Trường người dùng bắt buộc nhập/chọn có dấu `*` bằng `FormLabel required` và ghi chú `FormRequiredHint`. Không gắn dấu sao cho trường readonly/hệ thống tự cấp hoặc trường tùy chọn; trường mặc định bắt buộc vẫn cần giá trị hợp lệ.
- Có `aria-required`, `aria-invalid`, liên kết lỗi `aria-describedby`; dấu sao trang trí dùng `aria-hidden`. SelectTrigger nhận ref/onBlur của field để focus đúng ô lỗi.
- Thiếu/sai dữ liệu: giữ form và nội dung đã nhập, hiển thị lỗi tiếng Việt ngay dưới field, focus lỗi đầu tiên và thông báo chung. Không chỉ đổi màu hoặc hiện toast rồi đóng form.
- Có thể dùng `noValidate` để thống nhất thông báo RHF/Zod. HTML `required` hoặc nút disabled không thay validation server. Lỗi `fieldErrors` từ action gắn bằng `form.setError`; lỗi nghiệp vụ chung vẫn hiển thị rõ.

## 7. Tra cứu nghiệp vụ riêng

- [HR/phòng ban](HR-RULES.md): trường hồ sơ, nguồn dữ liệu, người phụ trách và nghiệp vụ nghỉ việc.
- [Phân quyền](ROLE-MANAGEMENT-RULES.md): ma trận quyền, gán role và phạm vi quản trị.
- [Tài khoản/Profile/Dashboard](PROFILE-DASHBOARD-RULES.md): mặc định cấp tài khoản, bàn giao, profile và bàn làm việc cá nhân.
- [Công việc](TASK-MANAGEMENT-RULES.md) hướng dẫn dải tiến trình ticket, bảng trạng thái phòng và lịch sử xử lý.
- [Workflow](WORKFLOW-RULES.md): mẫu quy trình, người được giao và quyền duyệt/thực hiện.

## 8. Nguyên tắc UX ưu tiên

1. **Thiết kế từ công việc của người dùng.** Mỗi màn hình phải giúp người dùng nhận biết đang làm việc gì, với đối tượng nào và bước tiếp theo là gì. Ưu tiên khả năng hoàn thành công việc hơn trang trí hoặc thuận tiện triển khai; giữ đúng nghiệp vụ, dữ liệu và quyền.

2. **Thao tác đúng ngữ cảnh.** Điều khiển của một bảng, mô hình hoặc đối tượng đặt trong hoặc sát vùng đó. Phân biệt rõ thao tác toàn trang và thao tác cục bộ; không buộc người dùng tìm nút ở nơi không liên quan.

3. **Giảm thao tác và nhập liệu lặp.** Tận dụng dữ liệu đã có, tìm/chọn và giá trị mặc định có căn cứ. Ưu tiên xử lý tại chỗ khi tác vụ đơn giản; tác vụ dài có không gian riêng. Không tự suy quyết định nghiệp vụ chỉ để giảm số lần bấm.

4. **Bảo toàn ngữ cảnh làm việc.** Sau xem chi tiết, chỉnh sửa, làm mới hoặc thay kích thước vùng xem, giữ lựa chọn, bộ lọc, trang, vị trí cuộn và góc nhìn còn phù hợp. Lỗi lưu phải giữ nội dung đã nhập; không âm thầm bỏ thay đổi chưa lưu.

5. **Hiển thị theo mức độ cần thiết.** Làm rõ hành động chính, giữ thao tác thường dùng dễ tiếp cận; thông tin phụ và thiết lập nâng cao mở khi cần. Không giấu chức năng thiết yếu trong nhiều tầng menu hoặc đưa mọi lựa chọn lên cùng lúc.

6. **Nhất quán và dễ khám phá.** Cùng hành động dùng cùng tên, biểu tượng và cách phản hồi giữa các tính năng. Thao tác thiết yếu phải dùng được bằng chuột, chạm và bàn phím; không chỉ dựa vào hover, nhấp đúp hoặc kéo thả.

7. **Phản hồi nhanh và trung thực.** Phản hồi ngay khi nhận thao tác; chỉ khóa phần đang xử lý khi có thể. Phân biệt đang lưu, đã lưu và lưu lỗi. Hiệu ứng không được cản thao tác hoặc làm nặng thiết bị; không báo thành công trước khi được xác nhận.

8. **Dễ sửa sai.** Lỗi phải chỉ rõ vấn đề và cách xử lý. Xác nhận khi hành động khó đảo ngược hoặc có ảnh hưởng đáng kể; tránh hỏi lại thao tác thông thường. Khi hỗ trợ hoàn tác, phải khôi phục đúng dữ liệu và lịch sử, không chỉ đổi hình hiển thị.

9. **Kiểm chứng bằng tác vụ thực tế.** Đánh giá luồng hoàn thành công việc, không chỉ ảnh giao diện. Khi tối ưu, ghi nhận bước dư thừa, thời gian chờ, điểm gây nhầm và khả năng phục hồi lỗi trước–sau; kết hợp kiểm thử kỹ thuật với phản hồi dùng thử. Khi nghiệm thu màn hình xử lý, cho người dùng mở một hồ sơ và chỉ ra bước hiện tại, người đang đến lượt và hành động họ có thể làm ngay trên màn hình chính. Thử thêm một nhánh trả lại hoặc bị chặn nếu luồng có nhánh đó. Ghi kết quả vào plan tính năng.

10. **Kiểm soát mật độ thông tin và tránh lặp.** Mỗi vùng hiển thị phải phục vụ một nhu cầu nhận biết hoặc thao tác cụ thể. Không lặp cùng thông tin trong một hàng, thẻ hoặc màn hình nếu không giúp phân biệt đối tượng hay ra quyết định. Nội dung dài và lịch sử trình bày tóm tắt, mở rộng khi cần; cảnh báo ảnh hưởng đến thao tác vẫn phải dễ thấy. Không giảm cỡ chữ hoặc thay toàn bộ nhãn bằng biểu tượng chỉ để nhét thêm nội dung.
