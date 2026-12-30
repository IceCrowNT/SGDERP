# Kế toán — Đề nghị thanh toán, tạm ứng, hoàn ứng và sổ tạm ứng

Cập nhật ngày 30/12/2026. **Đã phát hành đủ 32 SOP Kế toán** tại `/accounting/sops`. Người quản lý mở mẫu để sửa trực tiếp và bấm Lưu. Tại **Tài chính → Hồ sơ đề nghị**, quản trị viên cấp riêng quyền tạo ĐNTT, xem toàn bộ phiếu đã trình và duyệt theo cấp. Thực chi, tạm ứng và hoàn ứng thuộc các bước tiếp theo. [Rule phân hệ](../../.agents/rules/ACCOUNTING-REQUESTS-RULES.md) · [Bản mẫu phòng ban](DEPARTMENT-DEMO-CHECKLIST.md)

[A. Đặc tả yêu cầu](#a-đặc-tả-yêu-cầu) · [B. Thiết kế kỹ thuật](#b-thiết-kế-kỹ-thuật) · [Sơ đồ dữ liệu](#thiết-kế-db-cần-giữ) · [Từ điển trường](#tu-dien-truong)

## A. Đặc tả yêu cầu

**Kết quả cần đạt.** Nhân viên lập được đề nghị thanh toán (ĐNTT), đề nghị tạm ứng (ĐNTƯ) và đề nghị hoàn ứng (ĐNHƯ). Từ một khoản đã ứng, nhân viên mở được đúng phiếu hoàn ứng. Kế toán xem được số đã ứng, số đã quyết toán, số đã thu lại và số còn mở của từng nhân viên, truy ngược đến từng chứng từ. Quản lý SOP ở đây là cấu hình loại nghiệp vụ, chứng từ cần có và liên kết giữa các mẫu để người lập khỏi nhập lại.

### Thứ tự làm và điểm bàn giao

| Mốc | Giao được gì cho người dùng | Vì sao làm tại mốc này |
| --- | --- | --- |
| **0. Chốt mẫu và số liệu đối chiếu** | Kế toán và một phòng thử chọn một ca thanh toán trực tiếp, một ca ứng và bộ thu thừa/chi bổ sung. Chốt nhu cầu duyệt của từng loại hồ sơ, ai ghi thu/chi và căn cứ nào chứng minh tiền đã đi hoặc về. | Chốt ý nghĩa số liệu trước khi tạo bảng. Lấy mẫu đang dùng của Sao Đỏ làm căn cứ. |
| **1. Quản lý SOP tối thiểu** | Kế toán mở mẫu, chỉnh trực tiếp và bấm **Lưu** để phát hành. Có thể gắn mẫu **tạm ứng → hoàn ứng** và từng mẫu **thu thừa / chi bổ sung**, ngay khi tạo hoặc sau khi đã phát hành. | Các đơn cần tham chiếu một phiên bản nghiệp vụ xác định. Chỉ cấu hình đường liên kết một lần. |
| **2. ĐNTT độc lập** | Nhân viên có quyền **Tạo ĐNTT** lập đề nghị trả cho người thụ hưởng, đính kèm chứng từ và gửi. Luồng duyệt ĐNTT theo sáu vai trò ở mục bên dưới. Khi có chứng từ trả tiền, kế toán ghi nhận thực chi. | Kiểm tra đầu cuối phần dùng chung trên loại đơn đơn giản nhất. Khoản chi này không phát sinh dư tạm ứng. |
| **3. ĐNTƯ và sổ tạm ứng ban đầu** | Nhân viên xin ứng theo mục đích, số tiền và hạn quyết toán. Khi kế toán xác nhận đã chi, sổ hiện đúng khoản ứng. Nhấp tổng của nhân viên để xem từng phiếu gốc. | Có thể kiểm tra công nợ ngay sau lần chi đầu tiên. ĐNHƯ cần một khoản đã thực chi để đối trừ. |
| **4. ĐNHƯ và xử lý chênh lệch** | Từ khoản còn dư, bấm **Lập hoàn ứng**. Hệ thống điền sẵn người, phiếu gốc, SOP và số dư. Nhân viên kê chứng từ, kế toán kiểm số được chấp nhận. Duyệt xong, hệ thống cấn ứng và tạo đúng phiếu thu hoặc chi nháp nếu còn chênh lệch phải xử lý. | Hoàn thiện chuỗi chứng từ và kiểm tra sổ sau quyết toán, kể cả khi thu hoặc trả nhiều lần. |
| **5. Đối chiếu để nghiệm thu** | Phòng thử và kế toán đối chiếu từng hồ sơ với chứng từ thu/chi, sổ đang dùng và số tổng theo nhân viên. | Chỉ mở rộng đối tượng sử dụng sau khi giải thích được từng số dư. |

### Ai làm gì, trên màn hình nào

Tại tổng quan **Tài chính**, người có quyền xem hoặc quản lý SOP bấm thẻ **Quản lý SOP** để mở danh mục. Trong danh mục, người có quyền xem mở **Mẫu Omega** để tải một trong bốn mẫu Excel trống. Khi chỉnh SOP, người quản lý mở **Hạch toán → File import Omega** để chọn mẫu theo mã và tên, hoặc chọn **Chưa gắn mẫu**. Nút **Tải mẫu** đổi theo lựa chọn ngay trên form. Bấm **Lưu** để gắn lựa chọn với phiên bản SOP. Hai ô **Lưu ý và hồ sơ bắt buộc** và **Các mục kế toán cần kiểm tra** tự giãn hoặc thu theo nội dung và chiều rộng màn hình.

Danh mục SOP hiển thị mã, tên nghiệp vụ và ngay sau đó là cột **Biểu mẫu – chứng từ**. Cột này liệt kê tên hoặc mã chứng từ của từng mẫu theo thứ tự đã khai báo. Hai cột đầu thu gọn và tên nghiệp vụ dài tự xuống dòng. Tiếp theo là phân loại, mã Omega, TK Nợ và TK Có. Cột Phân loại hiển thị loại nghiệp vụ và nhóm gốc của Kế toán. Bấm tiêu đề cột để sắp xếp, bấm lại để đảo chiều. Thứ tự áp dụng cho kết quả tìm kiếm và lọc đang xem. Bảng **Mẫu Omega** có thứ tự riêng theo mã hoặc tên biểu mẫu, với nút tải Excel ở cột cuối. Trên màn hình hẹp có thể cuộn ngang trong bảng để xem các cột còn lại.

| Người dùng | Thao tác chính | Kết quả nhìn thấy |
| --- | --- | --- |
| Người lập | Vào **Tài chính → Hồ sơ đề nghị** để lập ĐNTT/ĐNTƯ. Với ĐNHƯ, mở thẳng từ khoản đã nhận. | Thấy hồ sơ của mình, người đang xử lý và nội dung cần bổ sung. Hai khoản cùng người có mã gốc riêng để chọn đúng. |
| Người kiểm tra và người duyệt | Mở đề nghị được giao trong Kế toán hoặc từ chuông. Đối chiếu bảng kê và tệp, ghi số chấp nhận theo dòng, duyệt hoặc trả lại kèm lý do. | Thấy chênh lệch giữa số kê khai và số duyệt, kể cả sau lần trình lại. |
| Kế toán/thủ quỹ được phân công | Mở danh sách chờ thu/chi, ghi ngày, số chứng từ, phương thức và số tiền thực tế. Vào **Sổ tạm ứng** lọc theo nhân viên, phòng, khoản còn mở và ngày đối chiếu. | Biết ai còn giữ tiền, khoản nào cần thu hồi, khoản nào công ty còn phải trả. Mỗi dòng mở được hồ sơ nguồn trong phạm vi quyền. |
| Người quản lý SOP | Vào Tài chính → Quản lý SOP. Tìm mẫu, mở để sửa hoặc tạo mới. Bấm **Lưu** để phát hành. Có thể ghi các bước xử lý tham khảo cho mẫu. Hiện tại danh mục chỉ lưu và hiển thị phân công dự kiến. Việc giao xử lý trên hồ sơ Kế toán thuộc M2–M4. | Danh mục hiển thị một dòng cho mỗi mã đang dùng. Khi nội dung thay đổi, hệ thống ghi phiên bản mới và giữ lịch sử của phiên bản trước. |

<a id="đề-xuất-giao-diện-đntt-để-kế-toán-góp-ý-trước-m2"></a>

### Trang ĐNTT và các bước tiếp theo

**Luồng ĐNTT.** Người đề nghị → Trưởng phòng ban → Kế toán → Kế toán trưởng → Giám Đốc Tài Chính → Tổng Giám Đốc. Phiếu đã ở bước Tổng Giám Đốc hoặc đã duyệt trước khi thêm cấp tài chính tiếp tục theo lượt cũ, với năm ô ký. Hồ sơ được trả và trình lại đi qua đủ sáu bước. Mỗi quyết định thuộc một bước và một lần trình. Trả bổ sung mở lại hồ sơ cho người lập và giữ lý do.

**Đã triển khai.** Tại `/accounting/requests`, người lập nhập số tiền và chọn hồ sơ nguồn. **Xem lại phiếu** lưu nháp, đọc chứng từ khi cần và mở phiếu trực tiếp từ dữ liệu của phiên bản đang duyệt. Bên dưới phiếu là nội dung từng chứng từ. Người lập xác nhận tại bản xem trước. Các cấp duyệt mở hồ sơ từ **Bàn làm việc → Đến lượt tôi → Chờ tôi duyệt**, từ danh sách của Tài chính hoặc từ chuông. Hàng đợi đọc bước hiện hành trực tiếp từ hồ sơ. Khi phiếu đang bổ sung, người đã trả phiếu mở lại được liên kết trong chat để đọc hồ sơ và chứng từ. Quyền này được xác định từ quyết định trả trong lịch sử của chính tài khoản.

| Việc cần làm | Cách thực hiện |
| --- | --- |
| Tìm và lập phiếu | Người lập có thể bắt đầu từ hóa đơn hoặc chọn SOP thủ công, nhập số tiền và liên kết một hồ sơ đã hoàn thiện thuộc bất kỳ mẫu quy trình nào trong phạm vi được xem. Ô hợp đồng chờ danh mục. Có thể lưu nháp khi SOP và bảng kê còn trống. |
| Dùng lại thông tin | Chọn hóa đơn trước SOP. Hệ thống đọc hạng mục, nội dung, bên bán, số tài khoản, ngân hàng và điền SOP phù hợp. Khi chưa xác định được SOP hoặc có nhiều tài khoản, người lập chọn hoặc điền thủ công. Người lập có thể sửa và đối chiếu số tiền chính nhập bằng số. Hệ thống sinh tiền bằng chữ. |
| Xét duyệt | Tài khoản đến lượt xem bảng kê và chứng từ, duyệt phiếu hoặc trả bổ sung kèm lý do. Người lập sửa và gửi lại trên cùng mã. |
| Xác nhận tiền đã chi | Người có quyền ghi số thực trả, ngày chi, phương thức, tài khoản/quỹ và số chứng từ rồi bấm **Xác nhận thực chi**. Nếu trả nhiều đợt, chi tiết hiển thị số còn lại. Trả đủ mới hiển thị **Đã chi đủ**. |

**Bố cục phiếu.** MISA AMIS dùng một dòng thông tin người lập ở đầu phiếu và bảng chi tiết chung cho các khoản thanh toán. SDG áp dụng cách đọc này cho cả phiếu nháp và phiếu đã gửi. Danh sách và phiếu bắt đầu tại lề trái chung của phân hệ. Khi vùng làm việc đủ rộng, phiếu đặt thông tin đề nghị và thụ hưởng cạnh nhau trong cột chính. Cột phải hiển thị các vai trò theo lượt duyệt của phiếu. Hồ sơ đã gửi trực tiếp đến kế toán vẫn hiển thị đúng lần gửi thực tế, không tự đánh dấu trưởng phòng đã duyệt. Khi vùng làm việc hẹp, người dùng có thể mở tiến trình ở đầu phiếu. Bên dưới là bảng kê với tiêu đề cột dùng chung, số tiền và tổng căn phải. Ở màn hình hẹp, từng ô hiện nhãn để người lập nhập theo thứ tự. Người lập có thể mở hướng dẫn chứng từ đầy đủ ngay cạnh nơi đính kèm tệp. [Hình minh họa phiếu của MISA AMIS](https://helpamis.misa.vn/amis-quy-trinh/kb/misa-huong-dan-thiet-lap-va-chay-quy-trinh-de-nghi-thanh-toan-hoa-don/)

**Ca thử đầu tiên đề xuất.** SD-NV25, chuyển khoản thanh toán công nợ nhà cung cấp. Phiếu điện tử lấy người lập, bảng kê và tổng tiền từ hồ sơ. Nhân viên gắn bản đối chiếu công nợ một lần. Kế toán xem bản đối chiếu và thông tin Omega trên cùng phiếu. Tiêu chí là lập, in phiếu và truy được chứng từ chi từ cùng mã. Nếu áp dụng bước duyệt, thử thêm trường hợp hồ sơ được trả bổ sung. [Hướng dẫn bản demo dùng để tham khảo](../../outputs/sao-luu-demo-ke-toan-20261207/tham-khao/Huong-dan-su-dung.txt)

Bộ ảnh trước đây minh họa một phương án duyệt để góp ý giao diện. Mẫu in hiện hành và phạm vi triển khai luồng duyệt được mô tả ở [phiếu ĐNTT](#phieu-dntt). [Bộ ảnh minh họa trên máy](../../outputs/de-xuat-dntt-20261208/De-xuat-ho-so-DNTT.pdf)

MISA AMIS hướng dẫn dành cột số được duyệt cho bước kiểm tra/phê duyệt và có tùy chọn cho người lập theo dõi số thực chi. Với SDG, đề xuất dùng một trang chi tiết cho cả hai việc, đổi nút theo người đang được giao. [MISA – Bảng chi tiết thanh toán](https://helpamis.misa.vn/amis-quy-trinh/kb/misa-huong-dan-thiet-lap-va-chay-quy-trinh-de-nghi-thanh-toan-hoa-don/) · [MISA – Theo dõi số tiền thực chi](https://helpamis.misa.vn/amis-quy-trinh/kb/cai-tien-ket-noi-voi-amis-ke-toan-tu-dong-lap-de-nghi-thanh-toan-khi-hoan-thanh-buoc-quy-trinh-theo-doi-so-tien-thuc-chi-tong-so-tien-tren-de-nghi/)

<a id="phieu-dntt"></a>

### Phiếu ĐNTT xuất khi hoàn thiện

**Mẫu Word dùng để điền dữ liệu.** Hai mẫu [tiền mặt](../../outputs/mau-word-dntt/templates/Mau-DNTT-tien-mat.docx) và [chuyển khoản](../../outputs/mau-word-dntt/templates/Mau-DNTT-chuyen-khoan.docx) dùng chung bố cục đã rà soát. Các trường được gắn thẻ trong Word. Bảng kê lặp theo hạng mục và danh sách chứng từ lặp theo tệp. Logo ở góc trên trái, quốc hiệu, tiêu ngữ và ngày lập ở góc trên phải. Tiêu đề phiếu căn giữa, cỡ 17 pt. Dưới tiêu đề là người đề nghị, phòng ban, hình thức thanh toán và bên thụ hưởng. Với chuyển khoản, phiếu ghi chủ tài khoản, số tài khoản và ngân hàng. Số tiền người lập nhập hiển thị đậm, cỡ 13 pt. Số bằng chữ nằm ngay bên dưới. Ba cột ghi phiếu đề xuất và QR, hợp đồng và QR khi có liên kết, danh sách tệp hóa đơn/chứng từ. QR mã ĐNTT nằm ở chân trái mỗi trang. Khung chữ ký đặt sau bảng kê, chia đều sáu ô rộng khoảng 28,3 mm: Người đề nghị, Trưởng phòng ban, Kế toán, Kế toán trưởng, Giám Đốc Tài Chính và Tổng Giám Đốc. Mẫu minh họa sau khi trưởng phòng duyệt có QR nhân sự, họ tên và ngày ký căn thẳng hàng ở hai ô đầu, bốn ô sau để trống. Ô hợp đồng đang trống. Chức năng đọc chứng từ dùng AI đọc hóa đơn để soạn bảng kê và nội dung ngắn, cho người lập rà soát chứng từ và số liệu. Số tiền người lập nhập là căn cứ độc lập; chỉ cho gửi khi tổng bảng kê khớp. Các cấp tiếp theo xem phiếu để duyệt hoặc trả bổ sung.

**Xuất phiếu.** Nút **In hồ sơ** chỉ xuất hiện ở trạng thái **Đã duyệt**. Máy chủ kiểm tra quyền đọc và trạng thái cho mỗi lần mở. PDF để in gồm phiếu theo mẫu Word tiền mặt hoặc chuyển khoản, sau đó là tất cả chứng từ theo thứ tự đính kèm. Hồ sơ cũ ở trạng thái đã gửi kế toán chỉ xem.

**Trợ lý trên Bàn làm việc.** Nhân viên có thể tìm phiếu cá nhân, xem hàng đợi hoặc lập phiếu từ các chứng từ đã gửi vào chat. Sau **Lưu nháp**, thẻ mở bản rà soát ngay cạnh chat. Người lập đối chiếu số tiền với bảng kê, xem chứng từ, chọn **Chỉnh sửa** để bổ sung hoặc **Xác nhận và gửi trưởng phòng** khi hồ sơ hợp lệ. Từ lịch sử, **Mở phiếu** hiển thị phiên bản hiện hành. Người phụ trách xác nhận trình, duyệt, trả phiếu hoặc phát hành thay đổi SOP theo quyền. Kết quả xác nhận được lưu cùng lượt chat. [Công cụ kế toán](../../src/lib/ai-payment.ts) · [Quy tắc hồ sơ](../../.agents/rules/ACCOUNTING-REQUESTS-RULES.md)

**Bước tiếp theo.** Cấp quyền cho tài khoản thí điểm, kiểm tra người phụ trách phòng và thử hóa đơn thực tế từ cả trang Kế toán lẫn chat với kết nối AI của công ty. Phần ghi nhận thực chi triển khai riêng.

### Quyết toán và tiêu chí nghiệm thu

Giả sử nhân viên đã nhận **10 triệu đồng**, chưa có lần quyết toán trước và đang chốt cuối đợt. Hệ thống dùng **chi phí được duyệt**. Nháp hoặc hồ sơ đang bổ sung chỉ hiển thị ước tính.

| Chi được duyệt | Cấn vào ứng | Số dư ứng ngay sau cấn | Hồ sơ còn việc gì |
| --- | ---: | ---: | --- |
| 7 triệu | 7 triệu | 3 triệu | Chờ thu 3. Nếu thực thu 2 thì sổ còn 1. |
| 10 triệu | 10 triệu | 0 | Hoàn tất ngay. |
| 11 triệu | 10 triệu | 0 | Chờ chi bổ sung 1. Sau khi có chứng từ thực chi mới hoàn tất toàn hồ sơ. |

Nếu SOP cho phép **quyết toán từng phần**, lần đầu duyệt 7 triệu và công việc còn tiếp tục thì 3 triệu là dư ứng còn mở. Lần cuối duyệt thêm 4 triệu thì cấn 3, công ty trả thêm 1. Không cộng lại khoản ứng 10 triệu ở lần thứ hai.

| Mã | Tiêu chí người dùng kiểm tra được |
| --- | --- |
| A0 | Kế toán chốt mẫu thí điểm, người phụ trách từng bước duyệt ĐNTT. Chốt quyền xem sổ, cách quyết toán từng phần/cuối và căn cứ thực thu/chi. |
| A1 | Tạo và phát hành được từng SOP độc lập. Người quản lý có thể gắn, đổi hoặc bỏ từng liên kết tạm ứng–hoàn ứng, thu hồi và chi bổ sung. Sửa SOP không làm đổi bản quy định hoặc người đang xử lý của hồ sơ đã gửi. |
| A2 | Xuất phiếu ĐNTT đúng dữ liệu hồ sơ, có QR mã đề nghị trên mỗi trang và sáu ô ký phản ánh các lượt xác nhận. Kế toán ghi thực chi đúng người và số tiền, sổ tạm ứng giữ nguyên. Kiểm tra trả bổ sung, gửi lại và quyết định đúng lần trình. |
| A3 | ĐNTƯ đã duyệt nhưng chưa chi có số thực ứng bằng 0. Chi đúng một khoản thì số tổng theo nhân viên bằng tổng các phiếu gốc của người đó. |
| A4 | Cả ba ca 7/10/11 và ca quyết toán hai lần ở trên cho đúng số. ĐNHƯ tự nhận đúng SOP và khoản gốc, bấm lại không lập thêm phiếu chênh lệch. |
| A5 | Từ tổng dư mở ra được các giao dịch và chứng từ tương ứng. Số dư tại ngày chọn khớp sổ đối chiếu. Người ngoài phạm vi không đọc được hồ sơ hoặc tệp qua liên kết trực tiếp. |

**Giả định cần xác nhận ở mốc 0.** Đề xuất thử một công ty, một phòng và kế toán, dùng VND. Mỗi ĐNTƯ giải ngân một lần theo số được duyệt. Mỗi ĐNHƯ gắn một ĐNTƯ đã chi, một ĐNTƯ có thể được quyết toán nhiều lần. ĐNTT trực tiếp thanh toán độc lập cho người thụ hưởng. Đề xuất chỉ theo dõi các khoản mới từ ngày bắt đầu pilot và ghi rõ phạm vi ở đầu sổ. Nếu kế toán cần cả khoản cũ, chốt cách chuyển số đầu kỳ theo từng người và phiếu gốc trước khi hiển thị tổng dư toàn đơn vị.

**Đối chiếu nghiệp vụ.** MISA AMIS cho chọn một hoặc nhiều phiếu ứng gốc, nhập số quyết toán lần này và lập phiếu thu/chi phần chênh. Frappe HR tách số đã cấp, đã quyết toán, đã thu lại và còn mở. Đề xuất một phiếu gốc trên mỗi ĐNHƯ giúp SDG dễ kiểm tra số dư, đánh đổi là hai khoản ứng phải lập hai phiếu khi quyết toán. Chỉ mở rộng sang phân bổ nhiều khoản nếu pilot có nhu cầu. [MISA AMIS – Quyết toán từng lần tạm ứng](https://helpact.misa.vn/kb/lap_chung_tu_quyet_toan_tam_ung/) · [Frappe HR – Employee Advance Summary](https://docs.frappe.io/hr/reports/employee-advance-summary)

Trong Dynamics 365 Business Central, doanh nghiệp có thể chọn yêu cầu duyệt chứng từ đầu vào và cấu hình người duyệt. Tại SDG, người quản lý phát hành mẫu danh mục độc lập với việc giao người duyệt một đề nghị. [Microsoft Learn – Thiết lập chứng từ đầu vào](https://learn.microsoft.com/en-us/dynamics365/business-central/across-how-setup-income-documents)

**Sau MVP.** Ngân sách phòng ban, duyệt động theo ngưỡng tiền, nhắc hạn/khóa ứng mới và số hóa hóa đơn là phần nâng cao. Hạn quyết toán và chuông giao việc thông thường vẫn thuộc hồ sơ. Kết nối Omega, đồng bộ ngân hàng và xây sổ cái kế toán tổng hợp là các phạm vi riêng. Khi xem xét số hóa, trợ lý hiện có thể đọc PDF/ảnh người dùng cung cấp. Cần bổ sung chức năng lấy dữ liệu từ chứng từ của đúng hồ sơ, gợi ý số hóa đơn, ngày và số tiền để người lập xác nhận. Các phép tính công nợ dùng số đã xác nhận và quy tắc xác định. [Rule Trợ lý AI](../../.agents/rules/AI-ASSISTANT-RULES.md)

## B. Thiết kế kỹ thuật

### Thiết kế DB cần giữ

**DB phát triển ngày 08/12/2026** có năm bảng trong `ke_toan`: SOP, đề nghị, dòng chi phí, tệp chứng từ và lượt duyệt đề nghị. Bảng phát sinh tiền thuộc giai đoạn thực chi và quản lý tạm ứng. [Trường dữ liệu đang dùng](../DATABASE-DICTIONARY.md)

| Bảng mới | Mốc đầu tiên | Dữ liệu sở hữu và quan hệ |
| --- | --- | --- |
| `sop_ke_toan` | 1 | Mã, tên, phiên bản, loại nghiệp vụ, trạng thái phát hành, checklist và chế độ quyết toán. Các bước xử lý ghi tại danh mục hiện chỉ dùng làm tham khảo. Phân công hồ sơ được xác định khi chốt nghiệp vụ ở M0. Các liên kết theo loại gồm `sop_hoan_ung_id` trên SOP ứng, `sop_thu_hoi_id` và `sop_chi_bo_sung_id` trên SOP hoàn ứng. Cả ba đều trỏ đến phiên bản của chính bảng này. |
| `de_nghi_ke_toan` | 2, mở rộng ở 3–4 | **Hồ sơ gốc** của ĐNTT, ĐNTƯ và ĐNHƯ. Giữ mã đề nghị, công ty, người lập, phòng tại lúc gửi, nội dung, FK phiên bản SOP, trạng thái xét duyệt, lần trình, bước/người đang xử lý và thời điểm gửi/duyệt. ĐNTT ghi bên thụ hưởng; ĐNTƯ ghi nhân viên nhận, số xin ứng, số duyệt và hạn quyết toán. Riêng ĐNHƯ có `tam_ung_goc_id` trỏ về ĐNTƯ và dấu quyết toán từng phần/cuối. |
| `dong_chi_phi_de_nghi` | 2, dùng lại ở 4 | Mỗi dòng thuộc một đề nghị, gồm nội dung, số/ngày chứng từ, số kê khai, số được chấp nhận và lý do điều chỉnh. Có thể tham chiếu một tệp của cùng đề nghị; nhiều dòng được dùng chung một tệp. Tổng bảng kê ĐNTT đối chiếu với số tiền đề nghị nhập riêng. |
| `tep_de_nghi_ke_toan` | 2 | Một đề nghị có nhiều tệp. Mỗi tệp có FK về đề nghị và công ty, khóa lưu trữ riêng tư, tên gốc, loại, dung lượng, mã băm, người và thời điểm tải. Lưu phiên bản tệp được trình để mở lại đúng chứng từ của lượt duyệt. |
| `luot_duyet_de_nghi` | 2 | Quyết định từng cấp, người xác nhận, thời điểm và lý do trả lại theo lần trình. |
| `phat_sinh_ke_toan` | 2, thêm loại ở 3–4 | Gắn đề nghị nguồn, loại phát sinh **chi thanh toán / chi ứng / cấn ứng / thu hồi / chi bổ sung**, số tiền, trạng thái nháp/đã xác nhận/hủy nháp, nguồn sự kiện tạo, người được giao xử lý phiếu tiền, tài khoản xác nhận và thời điểm. Ngày hiệu lực của dòng cấn là ngày duyệt quyết toán; phiếu tiền dùng ngày thực thu/chi, phương thức và số tham chiếu. Phiếu thu thừa/chi thêm giữ FK phiên bản SOP đích. Bản điều chỉnh ghi tham chiếu dòng đã xác nhận. |

```mermaid
erDiagram
    sop_ke_toan o|--o{ sop_ke_toan : "mau ke tiep theo loai"
    de_nghi_ke_toan ||--o{ luot_duyet_de_nghi : "luot trinh va xu ly"
    sop_ke_toan ||--o{ de_nghi_ke_toan : "phien ban da chon"
    de_nghi_ke_toan o|--o{ de_nghi_ke_toan : "tam ung goc cua hoan ung"
    de_nghi_ke_toan ||--o{ dong_chi_phi_de_nghi : "bang ke"
    de_nghi_ke_toan ||--o{ tep_de_nghi_ke_toan : "chung tu rieng"
    tep_de_nghi_ke_toan o|--o{ dong_chi_phi_de_nghi : "tep cua cung de nghi"
    de_nghi_ke_toan ||--o{ phat_sinh_ke_toan : "phat sinh theo ho so"
    sop_ke_toan o|--o{ phat_sinh_ke_toan : "mau thu hoac chi bo sung"
    phat_sinh_ke_toan o|--o{ phat_sinh_ke_toan : "cac lan thuc thu chi cua mot phieu"
    phat_sinh_ke_toan o|--o| phat_sinh_ke_toan : "dao mot dong da ghi so"
```

**Trạng thái sơ đồ.** Đã có quan hệ SOP → đề nghị → dòng kê/tệp. Các quan hệ khoản ứng gốc, gắn tệp theo từng dòng và phát sinh tiền thuộc các đợt sau.

**Hạ tầng dùng chung.** Công ty, nhân sự, phòng ban và tài khoản cung cấp định danh. Người quản lý cấp quyền Kế toán tại `/roles`. Nhật ký hoạt động ghi sự kiện, chuông mở đề nghị trong Kế toán. Năm bảng trên lưu dữ liệu nghiệp vụ. [Schema dùng chung](../../prisma/schema.prisma)

<a id="tu-dien-truong"></a>

#### Từ điển trường trong kế hoạch

[1. SOP](#kt-sop) · [2. Đề nghị](#kt-de-nghi) · [3. Dòng chi phí](#kt-dong-chi) · [4. Tệp chứng từ](#kt-tep) · [5. Phát sinh tiền](#kt-phat-sinh)

Tên trong cột **Trường** là tên cột dự kiến ở cả Prisma và PostgreSQL. Dấu `?` nghĩa là DB cho phép `NULL`. Cột cuối ghi thời điểm nghiệp vụ bắt buộc có giá trị. `Tiền` là `Decimal(18,0)` theo VND, `Date` là ngày nghiệp vụ (PostgreSQL `date`), `DateTime` là thời điểm xảy ra hành động. `JsonB` tương ứng với trường `Json` của Prisma và kiểu `jsonb` của PostgreSQL. Các trường mã lựa chọn dùng `String` với tập giá trị được kiểm tra khi ghi.

| Trường dùng chung | Kiểu | Có ở bảng nào và dùng để làm gì |
| --- | --- | --- |
| `id` | Int | Cả năm bảng. Khóa chính tự tăng. |
| `company_id` | Int | Cả năm bảng. FK tới `chung.cong_ty.id`. Mọi FK nghiệp vụ kiểm tra cùng công ty. |
| `created_at` | DateTime | Cả năm bảng. Mặc định thời điểm tạo. Trên bảng tệp, đây là lúc tải lên. |
| `updated_at` | DateTime | SOP, đề nghị, dòng chi phí và phát sinh. Tự cập nhật khi sửa dữ liệu được phép. Tệp và dòng tiền đã ghi sổ giữ nguyên nội dung. |

<a id="kt-sop"></a>

##### 1. `sop_ke_toan` — mẫu Kế toán, từ M1

Một dòng là một phiên bản SOP của một công ty. Khi lưu từ danh mục, người quản lý điền mã, tên và loại nghiệp vụ. Các liên kết tới mẫu tiếp theo đều tùy chọn. Danh mục nhập theo **Mã NV** vì nhiều nghiệp vụ dùng cùng một mã quy trình tham khảo.

| Trường riêng | Kiểu | Ý nghĩa và điều kiện |
| --- | --- | --- |
| `ma` | String | Mã ổn định của bộ SOP qua các phiên bản. |
| `ten` | String | Tên hiển thị khi chọn mẫu để lập đơn. |
| `nhom` | String | Nhóm tra cứu do kế toán đặt, giữ nguyên cột Phân loại của nguồn. Được để trống khi tạo mẫu mới. |
| `phien_ban` | Int | Số phiên bản, bắt đầu từ 1. Duy nhất theo `(company_id, ma, phien_ban)`. |
| `loai_nghiep_vu` | String | Khi lưu chọn `THANH_TOAN`, `TAM_UNG`, `HOAN_UNG`, `THU_HOI`, `CHI_BO_SUNG` hoặc `NGHIEP_VU_KHAC`. Mã `CHUA_PHAN_LOAI` dành cho dữ liệu nháp cũ. |
| `trang_thai` | String | Máy chủ lưu bản hiện hành ở `DA_PHAT_HANH`. Khi sửa nội dung đã phát hành, phiên bản cũ chuyển `NGUNG_SU_DUNG`. Bản `NHAP` từ trước có thể hoàn chỉnh và phát hành bằng nút Lưu. |
| `chung_tu_can_nop` | JsonB | Danh sách tên/mã biểu mẫu và chứng từ theo thứ tự. Nguồn Excel chỉ nêu tên tham chiếu. M2 cần xác nhận cách đánh dấu chứng từ bắt buộc trước khi kiểm đủ tệp. |
| `kiem_tra` | String | Các mục kế toán kiểm tra, giữ văn bản nhiều dòng. |
| `luu_y` | String | Lưu ý và hồ sơ bắt buộc được kế toán mô tả trong mẫu. |
| `tham_chieu_nguon` | JsonB | Năm trường hiển thị trực tiếp khi xem, tạo hoặc chỉnh mẫu gồm Mã SOP, SLA xử lý, File import Omega, TK Nợ và TK Có. Hai tài khoản lưu dạng văn bản để giữ nguyên ký hiệu hoặc nhiều mã. |
| `cac_buoc_xu_ly` | JsonB | Mảng có thứ tự. Mỗi bước lưu hành động kiểm tra/duyệt/xác nhận tiền, cách giao đích danh hoặc theo trưởng phòng người lập và ID tài khoản khi chỉ định. Mảng rỗng khi chưa cấu hình. Việc phát hành mẫu có thể hoàn tất trước khi chốt phân công. |
| `cho_phep_hoan_tung_phan` | Boolean | Mặc định `false`. Bật trên SOP hoàn ứng nếu cho phép quyết toán nhiều đợt. |
| `sop_hoan_ung_id` | Int? | Trên SOP tạm ứng, có thể chọn phiên bản SOP hoàn ứng hoặc để trống. |
| `sop_thu_hoi_id` | Int? | Trên SOP hoàn ứng, có thể chọn phiên bản SOP thu hồi tiền thừa hoặc để trống. |
| `sop_chi_bo_sung_id` | Int? | Trên SOP hoàn ứng, có thể chọn phiên bản SOP chi thêm hoặc để trống, độc lập với mẫu thu hồi. |

Mọi SOP có thể phát hành độc lập. Khi người quản lý gắn liên kết, mẫu đích phải đúng loại, cùng công ty và đang phát hành. Có thể chọn **Không liên kết** để bỏ một liên kết rồi lưu. Khi sửa SOP đích, hệ thống cập nhật liên kết của các mẫu đang dùng bằng phiên bản mới trong cùng giao dịch. Các phiên bản cũ giữ liên kết cũ. Máy chủ kiểm tra tài khoản đích danh đang hoạt động. Đến M2, hồ sơ sẽ xác định tài khoản cụ thể của trưởng phòng, chốt phân công và kiểm quyền nghiệp vụ. Tài khoản và thời điểm phát hành đã có trong nhật ký chung. M1 dùng `ACCOUNTING_SOP VIEW/MANAGE` theo công ty. Phát hành danh mục chưa giao hồ sơ cho ai nên M1 chỉ phản hồi cho người thao tác.

**Mẫu Excel import Omega.** Mỗi mã dùng chung một tệp trống trong kho riêng của công ty. Cột File import Omega trên SOP quyết định đường tải khi xem nghiệp vụ. Lần tải kiểm lại phiên và quyền `ACCOUNTING_SOP`; công ty lấy từ phiên. Bộ đã cài cho Sao Đỏ xuất phát từ workbook bốn sheet của Kế toán. Mỗi tệp chỉ chứa sheet tương ứng, giữ tên sheet, tiêu đề, thứ tự và định dạng cột.

| Mã | Sheet trong file gốc | Số cột | Số SOP dùng mã trong 32 mẫu ban đầu |
| --- | --- | ---: | ---: |
| GE3017 | `03_GE3017_PKT` | 34 | 12 |
| GE3022 | `04_GE3022_PCT` | 28 | 7 |
| GE3033 | `05_GE3033_PMH` | 25 | 2 |
| GE3044 | `06_GE3044_BNN` | 35 | 11 |

**Phân loại bộ 32 SOP của Sao Đỏ.** Dữ liệu gốc có 32 mã SD-NV01 đến SD-NV32, 22 nhóm chi tiết và 11 mã SOP tham khảo. Sau đây là cách dùng từng mã trong Kế toán.

| Loại nghiệp vụ | Mã SD-NV | Số mẫu |
| --- | --- | ---: |
| Thanh toán | 07, 12–14, 21, 23–29 | 12 |
| Tạm ứng nhân viên | 01, 02 | 2 |
| Hoàn ứng nhân viên | 03, 04 | 2 |
| Thu hồi tiền ứng thừa | 05 | 1 |
| Chi bổ sung hoàn ứng | 06 | 1 |
| Nghiệp vụ kế toán khác | 08–11, 15–20, 22, 30–32 | 14 |

NV07 và NV14 chi tiền ứng trước cho nhà thầu, nhà cung cấp và theo dõi theo đối tác. Trong 14 mẫu nghiệp vụ khác, 11 mẫu ghi nhận mua hàng, chi phí hoặc công nợ, một mẫu chuyển tiền nội bộ và hai mẫu đầu tư tài chính. NV19 ghi nhận chi phí phần mềm và khoản nhân viên chi hộ. Nhóm chi tiết, tài khoản, checklist, mã Omega và hướng dẫn nguồn được giữ để tra cứu.

Liên kết mặc định NV01 → NV04 cho công tác, NV02 → NV03 cho mua hàng. NV01 cũng bao gồm chi văn phòng và mua lẻ. Trước M3, đối chiếu với Kế toán trường hợp cần chọn NV03 khi quyết toán khoản ứng tiền mặt đa mục đích. Cả NV03 và NV04 dùng NV05 để thu thừa, NV06 để chi bù. Các bước xử lý đề nghị có thể cấu hình trong M2 khi SDG chốt phân công. M1 giữ trống nếu chưa có phân công thực tế. [Công cụ nhập và đối chiếu](../../scripts/import-accounting-sops.ts)

<a id="kt-de-nghi"></a>

##### 2. `de_nghi_ke_toan` — một hồ sơ cho mỗi đề nghị, từ M2

**Hiện hành.** ĐNTT lưu người lập, phòng ban, ngày đề nghị, dự án tùy chọn, số tiền, độ ưu tiên, lịch sử trình và duyệt. Ngày đến hạn được ghi cùng giao dịch duyệt cuối. Khi người lập chọn SOP, phiếu giữ phiên bản đã chọn. Bảng dưới cũng mô tả các trường dự kiến cho ĐNTƯ và ĐNHƯ.

| Trường riêng | Kiểu | Ý nghĩa và điều kiện |
| --- | --- | --- |
| `ma` | String | Mã đề nghị cấp khi tạo nháp, duy nhất theo công ty. |
| `sop_id` | Int? | Với ĐNTT, chỉ lưu phiên bản SOP thanh toán nếu người lập chọn. |
| `do_uu_tien` | String | Mặc định THONG_THUONG. Hạn thanh toán là ngày duyệt cuối cộng số ngày của mức ưu tiên. |
| `tai_khoan_lap_id` | Int | FK tới `tai_khoan` đã lập hồ sơ. |
| `department_id` | Int? | FK tới `phong_ban` của người lập. Chốt ở lần gửi đầu, dùng lại khi trình bổ sung. |
| `noi_dung` | String | Mục đích đề nghị, cho phép để trống cả khi gửi. |
| `trang_thai` | String | ĐNTT dùng NHAP, TRUONG_PHONG, KE_TOAN, KE_TOAN_TRUONG, GIAM_DOC_TAI_CHINH, GIAM_DOC, BO_SUNG, DA_DUYET. CHO_KIEM_TRA áp dụng cho phiếu cũ. |
| `lan_trinh` | Int | Bắt đầu từ 0, tăng một lần khi gửi hoặc trình lại. |
| `phien_ban_ghi` | Int | Bắt đầu từ 1, tăng khi nội dung, chứng từ hoặc bước của hồ sơ thay đổi. Dùng để phát hiện thao tác trên bản cũ, kể cả hai thao tác cùng lần trình. |
| `ma_buoc_hien_tai` | String? | Mã bước trong bản đã chốt của SOP, bắt buộc khi chờ người kiểm tra/duyệt. |
| `tai_khoan_xu_ly_id` | Int? | FK tới `tai_khoan` đang được giao bước kiểm/duyệt. Dùng để tìm việc đến lượt. Khi trả bổ sung, người lập nhận lại hồ sơ. |
| `lich_su_trinh` | JsonB | Mặc định `[]`. Mỗi lần trình lưu bản nộp, phân công từng bước và kết quả từng bước theo quy tắc dưới bảng. |
| `gui_luc` | DateTime? | Thời điểm gửi của lần trình gần nhất. |
| `duyet_luc` | DateTime? | Thời điểm duyệt chấp nhận cuối cùng. |
| `ten_ben_thu_huong` | String? | ĐNTT lưu tên cá nhân hoặc tổ chức thụ hưởng. Khi để trống, hệ thống lấy tên người lập. |
| `phuong_thuc_de_nghi` | String? | M2, hình thức thanh toán ghi trên ĐNTT, mặc định tiền mặt. Phương thức thực trả được ghi tại phát sinh tiền. |
| `so_tk_thu_huong`, `ngan_hang_thu_huong` | String? | M2, thông tin nhận chuyển khoản đã xác nhận trên hồ sơ. Trường số tài khoản lưu dạng chuỗi để giữ số 0 đầu. |
| `nguoi_nhan_ung_id` | Int? | M3, ĐNTƯ. FK tới `nhan_su` thực nhận tiền, bắt buộc khi gửi. Là người đứng tên công nợ. |
| `so_tien_xin_ung` | Tiền? | M3, ĐNTƯ. Bắt buộc và lớn hơn 0 khi gửi. |
| `so_tien_ung_duoc_duyet` | Tiền? | M3, ĐNTƯ. Ghi khi duyệt cấp ứng, trong giới hạn số xin. Số thực chi lấy từ phát sinh. |
| `han_quyet_toan` | Date? | M3, ĐNTƯ. Hạn hoàn ứng cần có khi gửi. |
| `tam_ung_goc_id` | Int? | M4, ĐNHƯ. FK về `de_nghi_ke_toan.id` của đúng ĐNTƯ đã thực chi, có ngay khi mở nháp từ khoản ứng. Nhiều ĐNHƯ có thể trỏ cùng một gốc. |
| `kieu_quyet_toan` | String? | M4, ĐNHƯ. Chọn `TUNG_PHAN` hoặc `CUOI` khi gửi, trong phạm vi SOP cho phép. |

Bản nộp ghi số lần trình, thời điểm, người gửi, các giá trị nghiệp vụ, bảng kê, ID tệp và danh sách mã bước kèm ID tài khoản được giao. Với bước theo trưởng phòng, tra `phong_ban.nguoi_phu_trach_id` rồi đối chiếu `tai_khoan.employee_id`. Nếu chưa xác định được đúng một tài khoản đủ quyền, yêu cầu bổ sung phân công. Khi trả hoặc duyệt, thêm kết quả gồm mã bước, tài khoản thực hiện, thời điểm, quyết định, lý do và số được chấp nhận theo từng dòng vào đúng lần trình. Bản nộp ban đầu và kết quả các bước trước được giữ nguyên. Các ID lịch sử trong JSONB là bản chụp, các FK của người lập, người xử lý hiện tại và phiếu ứng gốc là cột quan hệ thật.

**Dữ liệu xuất phiếu ĐNTT dự kiến.** Chốt phiên bản mẫu in, tên pháp nhân, người lập, phòng ban, bên thụ hưởng, hình thức và thông tin chuyển khoản, dự án hoặc hạn thanh toán nếu có, bảng kê và danh sách tệp tại lần hoàn thiện. Sinh số tiền bằng chữ từ tổng đề nghị. Nếu áp dụng bước kế toán duyệt, lấy số được duyệt từ quyết định của đúng lần trình. Lịch sử xử lý trong ERP giữ tài khoản, thời điểm và kết quả. Khi in lại, lấy đúng bản dữ liệu và phiên bản mẫu đã chốt.

<a id="kt-dong-chi"></a>

##### 3. `dong_chi_phi_de_nghi` — bảng kê của ĐNTT và ĐNHƯ, từ M2

ĐNTT hiện lưu thứ tự, diễn giải, số/ngày chứng từ và số tiền kê khai. Số chấp nhận, lý do điều chỉnh và FK tới tệp theo dòng là thiết kế cho bước kiểm tra tiếp theo.

| Trường riêng | Kiểu | Ý nghĩa và điều kiện |
| --- | --- | --- |
| `de_nghi_id` | Int | FK tới đề nghị sở hữu dòng. M2 dùng cho ĐNTT, M4 dùng lại cho ĐNHƯ. |
| `thu_tu` | Int | Thứ tự hiển thị, bắt đầu từ 1, duy nhất trong một đề nghị. |
| `noi_dung` | String | Khoản đã chi hoặc nội dung cần thanh toán. Bắt buộc khi gửi dòng. |
| `so_chung_tu` | String? | Số hóa đơn hoặc số chứng từ chi phí. Bắt buộc theo bộ chứng từ của SOP. |
| `ngay_chung_tu` | Date? | Ngày trên chứng từ chi phí, yêu cầu theo SOP. |
| `so_tien_ke_khai` | Tiền | Số người lập kê cho dòng, lớn hơn 0 khi gửi. |
| `so_tien_chap_nhan` | Tiền? | Trống khi chưa kiểm. Khi chốt kết quả, từ 0 đến số kê khai. Giá trị 0 nghĩa là loại toàn bộ dòng. |
| `ly_do_dieu_chinh` | String? | Bắt buộc khi số chấp nhận thấp hơn số kê khai. |
| `tep_id` | Int? | FK tới tệp bằng chứng của cùng đề nghị. Nhiều dòng có thể dẫn cùng một hóa đơn. |

Tiền đề nghị và tiền được chấp nhận của ĐNTT/ĐNHƯ lấy bằng tổng các dòng tương ứng. Khi quyết toán cuối để trả lại toàn bộ tiền ứng, số chi phí được duyệt có thể bằng 0. FK `(tep_id, de_nghi_id, company_id)` tham chiếu `(id, de_nghi_id, company_id)` duy nhất của bảng tệp, bảo đảm dòng chi phí chỉ dùng tệp thuộc hồ sơ đó.

<a id="kt-tep"></a>

##### 4. `tep_de_nghi_ke_toan` — chứng từ đính kèm, từ M2

Hiện lưu tệp theo hồ sơ, khóa yêu cầu tải lên, khóa kho riêng, tên gốc, MIME, kích thước, SHA-256, người và thời điểm tải. Gắn tệp theo từng mục checklist/lần trình là hướng mở rộng.

| Trường riêng | Kiểu | Ý nghĩa và điều kiện |
| --- | --- | --- |
| `de_nghi_id` | Int | FK tới đề nghị sở hữu tệp. |
| `ma_muc_chung_tu` | String? | Mã mục trong checklist SOP, dùng kiểm đủ chứng từ. Tệp bổ trợ ngoài checklist được để trống. |
| `khoa_luu_tru` | UUID | Khóa duy nhất của nội dung trong kho riêng tư. |
| `ten_tep_goc` | String | Tên tệp người dùng tải lên. |
| `loai_mime` | String | Loại nội dung đã kiểm tra khi nhận tệp. |
| `kich_thuoc` | Int | Số byte của tệp. |
| `sha256` | Char(64) | Mã băm để kiểm tra nội dung đã lưu. |
| `tai_khoan_tao_id` | Int | FK tới tài khoản tải tệp. |
| `ma_yeu_cau` | UUID | Duy nhất trong một đề nghị, tải lại cùng yêu cầu trả về cùng tệp. |

Mỗi bản tải mới có `id` và khóa kho riêng. Bản nộp giữ danh sách ID tệp của từng lần trình. Nếu M0 yêu cầu bằng chứng cho từng **giao dịch tiền thực tế**, bổ sung `phat_sinh_id Int?` tham chiếu phát sinh của cùng đề nghị khi triển khai yêu cầu đó.

<a id="kt-phat-sinh"></a>

##### 5. `phat_sinh_ke_toan` — thiết kế cho bước thực thu/chi tiếp theo

| Trường riêng | Kiểu | Ý nghĩa và điều kiện |
| --- | --- | --- |
| `de_nghi_id` | Int | FK tới đề nghị nguồn. Chi thanh toán thuộc ĐNTT, chi ứng thuộc ĐNTƯ, cấn ứng/thu hồi/chi thêm thuộc ĐNHƯ. Từ ĐNHƯ truy về khoản ứng qua `tam_ung_goc_id`. |
| `loai_phat_sinh` | String | M2 `CHI_THANH_TOAN`, M3 thêm `CHI_UNG`, M4 thêm `CAN_UNG`, `THU_HOI`, `CHI_BO_SUNG`. |
| `trang_thai` | String | `YEU_CAU` cho phiếu thu/chi nháp, `HUY_NHAP` khi hủy yêu cầu, `DA_XAC_NHAN` cho dòng đã ghi sổ. Mức hoàn thành của phiếu gốc tính từ các lần thực hiện. |
| `so_tien` | Tiền | Luôn lớn hơn 0. Trên phiếu yêu cầu là số phải thu/chi ban đầu. Trên dòng xác nhận là số thực hiện lần này. |
| `lan_trinh` | Int | Lần trình được duyệt của đề nghị nguồn. Giao dịch thu/chi kế thừa từ phiếu yêu cầu. |
| `phieu_yeu_cau_id` | Int? | FK cùng bảng. Mỗi giao dịch tiền thực tế trỏ tới phiếu yêu cầu cùng đề nghị và loại. Dòng cấn ứng được ghi trực tiếp khi duyệt. |
| `sop_id` | Int? | M4. FK tới phiên bản SOP thu hồi/chi bổ sung trên phiếu yêu cầu chênh lệch. Các lần thực hiện tra qua phiếu này. |
| `tai_khoan_xu_ly_id` | Int? | FK tới tài khoản được giao phiếu yêu cầu thu/chi. Bắt buộc khi giao việc. |
| `tai_khoan_xac_nhan_id` | Int? | FK tới tài khoản thực hiện, bắt buộc ở dòng đã xác nhận. Với cấn ứng, là người duyệt quyết toán cuối của lần trình. |
| `xac_nhan_luc` | DateTime? | Thời điểm hệ thống ghi nhận xác nhận hoặc giao dịch đảo. |
| `ngay_hieu_luc` | Date? | Bắt buộc khi ghi sổ. Thu/chi dùng ngày tiền thực đi/về, cấn ứng dùng ngày duyệt, giao dịch đảo dùng ngày điều chỉnh. Dùng để tính số dư tại ngày chọn. |
| `phuong_thuc` | String? | Khi xác nhận tiền thực tế, chọn `TIEN_MAT` hoặc `CHUYEN_KHOAN`. |
| `ma_so_quy_hoac_tai_khoan` | String? | Mã sổ quỹ hoặc định danh tài khoản ngân hàng của công ty, bắt buộc cho giao dịch tiền thực tế. |
| `so_chung_tu` | String? | Số phiếu quỹ hoặc mã giao dịch ngân hàng, bắt buộc cho giao dịch tiền thực tế. |
| `khoa_su_kien` | String? | Khóa duy nhất theo công ty cho mỗi kết quả sinh tự động, tạo từ đề nghị, lần trình và loại kết quả để chặn sinh trùng phiếu hoặc cấn ứng. |
| `ma_yeu_cau` | UUID? | Khóa duy nhất theo công ty cho thao tác xác nhận thu/chi hoặc đảo. Gửi lại cùng thao tác trả về kết quả đã ghi. |
| `dao_cua_id` | Int? | FK cùng bảng, trỏ đúng một dòng đã ghi sổ cần đảo. Đề xuất đảo toàn dòng một lần, giữ cùng đề nghị, loại, phiếu yêu cầu và số tiền, tính ngược dấu khi lên sổ. |
| `ly_do_dao` | String? | Bắt buộc khi có `dao_cua_id`. Lần điều chỉnh lưu người, ngày và thời điểm riêng. |

Ví dụ, ĐNHƯ quyết toán cuối còn thừa 3 triệu. Hệ thống tạo một phiếu `THU_HOI` giá trị 3 triệu. Kế toán thu 2 triệu tạo dòng xác nhận 2 triệu liên kết phiếu đó. Danh sách còn phải thu hiển thị 1 triệu. Khi thu nốt, dòng xác nhận thứ hai có chứng từ và ngày riêng. Phiếu yêu cầu giữ số ban đầu, sổ chỉ cộng các dòng đã xác nhận. Chỉ hủy nháp khi phiếu chưa có giao dịch thực hiện. ĐNTƯ thí điểm chỉ được có một lần chi ứng có hiệu lực.

**Khóa và chỉ mục cần kiểm chứng khi làm migration**

- Các FK nghiệp vụ dùng cặp ID và công ty, hoặc bộ ba ID, đề nghị và công ty cho quan hệ cần khớp hồ sơ. Bảng đích có khóa duy nhất tương ứng. Dùng `RESTRICT` để bảo toàn truy nguyên. Kiểm tra bằng ràng buộc hoặc trigger khi FK chưa biểu diễn đủ điều kiện về loại SOP, ĐNTƯ gốc, loại phiếu và dòng đảo.
- Trên phát sinh tiền, khóa duy nhất có điều kiện áp dụng cho `(company_id, khoa_su_kien)`, `(company_id, ma_yeu_cau)` và `dao_cua_id` khi có giá trị. Trong pilot một chứng từ tiền cho một nghĩa vụ, giao dịch thu/chi gốc có khóa duy nhất theo công ty, phương thức, mã sổ quỹ/tài khoản và số chứng từ đã chuẩn hóa. Giao dịch đảo tham chiếu giao dịch gốc.
- Tra hồ sơ bằng mã trong công ty, việc chờ theo người và trạng thái, ĐNTƯ theo người nhận và ĐNHƯ theo khoản gốc. Tra dòng tiền theo đề nghị và ngày hiệu lực, các lần thực hiện theo `phieu_yeu_cau_id`. Khi ghi tiền, khóa phiếu yêu cầu trước khi kiểm tổng đã thu/chi ròng và phần còn lại.

**Ràng buộc trước khi có dữ liệu thật**

- Dùng FK cùng công ty và `RESTRICT` cho liên kết cần giữ lịch sử. Mã đề nghị duy nhất theo công ty, do Kế toán cấp an toàn khi tạo nháp. SOP duy nhất theo `(company_id, ma, phien_ban)`. Khi phát hành, kiểm tra các SOP đích đúng loại và đã phát hành trong công ty. Khi sửa bộ đã phát hành, tạo phiên bản mới.
- Đề nghị gắn phiên bản SOP đã chọn. Khi gửi, chốt phòng người lập và các bước/người xử lý theo SOP. Theo thiết kế M3–M4, ĐNHƯ mở từ khoản ứng dùng phiên bản SOP đích nếu khoản đó có cấu hình liên kết. Trường hợp chưa gắn mẫu, cách chọn khi lập hồ sơ sẽ được chốt ở M3–M4. Ngừng nhận đơn mới vẫn cho xử lý chuỗi đã phát sinh. Nếu thiếu người đủ quyền, báo người phụ trách Kế toán bổ sung phân công, giữ nguyên hồ sơ và số dư.
- Với ĐNHƯ, bắt buộc chọn ĐNTƯ của đúng người nhận ứng trong cùng công ty, còn số thực ứng được phép quyết toán. ĐNTT và ĐNTƯ để trống FK gốc. Nếu M0 cho phép lập thay, lưu riêng người lập và người nhận ứng. Phiếu thu/chi phát sinh vẫn thuộc đề nghị nguồn.
- Tiền VND dùng `Decimal(18,0)`. Số phát sinh dương, số được chấp nhận nằm trong khoảng từ 0 đến số kê khai. Mỗi lần gửi/trình lại, lưu bản chốt bất biến gồm bảng kê, số tiền và danh sách ID tệp; đề xuất lưu các bản chốt theo lần trình trong JSONB của đề nghị cho MVP. Quyết định duyệt tham chiếu đúng lần trình. Nhật ký chung ghi hành động, người, thời điểm, lần trình và kết quả; dữ liệu tài chính chi tiết được đọc từ hồ sơ qua quyền Kế toán.
- Phiếu tiền nháp là việc đang chờ. Nghiệp vụ **cấn ứng** được ghi nhận một lần khi ĐNHƯ có kết quả duyệt chấp nhận cuối cùng. Các loại **thu/chi tiền** chỉ tính vào sổ khi người có quyền xác nhận giao dịch thực. Khi trả lại, từ chối hoặc hủy trước duyệt, giữ lịch sử và giải phóng yêu cầu đang chờ; phiếu đó không tạo phát sinh đã xác nhận.
- Với ĐNTƯ thí điểm, mỗi phiếu chỉ có một lần cấp ứng có hiệu lực, đúng số tiền được duyệt. Với ĐNTT và khoản chênh lệch, tổng thực thu/chi trên một nghĩa vụ luôn nằm trong giới hạn còn phải thu/trả. Khi số cần xử lý bằng 0, bỏ qua dòng cấn hoặc phiếu tiền có giá trị 0.

### Cách tính sổ và chọn đúng bộ SOP

Tính theo **từng ĐNTƯ gốc**, sau đó cộng theo người được cấp ứng. Chỉ lấy phát sinh đã xác nhận đến ngày đối chiếu, tính cả điều chỉnh có hiệu lực đến ngày đó.

- **Dư ứng** = tổng thực chi ứng − tổng cấn vào chi phí đã duyệt − tổng tiền thực thu lại. Ở mỗi lần duyệt ĐNHƯ, số cấn là phần nhỏ hơn giữa số dư còn khả dụng của phiếu gốc và chi phí được duyệt lần này.
- **Còn phải trả nhân viên trên ĐNHƯ** = chi phí được duyệt của lần này − phần đã cấn của lần này − số đã thực chi bổ sung cho ĐNHƯ. Khoản trả thêm không làm giảm dư ứng lần nữa. ĐNTT trực tiếp cũng nằm ngoài số dư ứng.
- Nếu là quyết toán cuối và còn dư ứng, tạo nháp thu số còn lại theo SOP thu hồi. Nếu chi phí được duyệt lớn hơn phần đã cấn, tạo nháp chi phần thiếu theo SOP chi bổ sung. Việc điền sẵn mẫu thu hoặc chi ở M4 chỉ áp dụng cho nhánh đã gắn SOP. Cách chọn mẫu cho nhánh còn trống cần chốt khi triển khai hồ sơ. Nếu bằng nhau thì kết thúc khi không còn nghĩa vụ mở. Quyết toán từng phần có thể để dư mở cho lần kế tiếp. Khóa nhận thêm ĐNHƯ sau khi đã duyệt quyết toán cuối của khoản gốc, kể cả khi đang chờ thu/chi; việc mở lại cần xử lý điều chỉnh có căn cứ.
- Nếu xác nhận thu/chi một phần, ghi số thực hiện, giữ phần còn lại chờ xử lý trên cùng hồ sơ. Bấm lại cùng yêu cầu trả về kết quả cũ. Sổ là truy vấn từ các phát sinh và đề nghị gốc, có chỉ mục theo công ty, đề nghị nguồn, khoản gốc, người và ngày hiệu lực ở các bảng tương ứng. Không cần bảng số dư cập nhật bằng tay.

### Dữ liệu rà soát và xét duyệt ĐNTT

| Bảng | Trường | Cách sử dụng |
| --- | --- | --- |
| `de_nghi_ke_toan` | `so_tien_de_nghi` (numeric 18,0), `phieu_de_xuat_id` (int, tùy chọn) | Lưu số tiền chính và FK đề xuất cùng công ty. Phiếu cũ chưa có số tiền riêng hiển thị tổng bảng kê. |
| `dong_chi_phi_de_nghi` | `so_luong`, `don_gia` (varchar 60, tùy chọn) | Giữ cách ghi đơn vị và đơn giá trên chứng từ. Đối chiếu bằng cột thành tiền VND. |
| `luot_duyet_de_nghi` | `id`, `company_id`, `de_nghi_id`, `tai_khoan_id`, `nhan_su_id`, `lan_trinh`, `buoc`, `quyet_dinh`, `ho_ten`, `ly_do`, `created_at` | Mỗi bước một quyết định trong lần trình. Gửi lại tăng lần trình. Mẫu chỉ điền chữ ký của lần trình đang xét. |

### Tiếp nhận ĐNTT đang áp dụng

- Tại **Vai trò → Kế toán → Đề nghị thanh toán**, `PAYMENT_CREATE MANAGE` cho phép lập mới từ Tài chính và chat. Kiểm tra lại khi lưu. Người lập vẫn hoàn thiện được nháp đã lưu hoặc phiếu cần bổ sung khi mất quyền tạo.
- `PAYMENT_VIEW_ALL VIEW` mở **Toàn bộ đã trình** để lọc theo trạng thái và tìm theo mã, người lập, nội dung. Được đọc phiếu và chứng từ cùng công ty, kể cả phiếu đã trả bổ sung, được in sau khi duyệt xong. Loại nháp. Không thay đổi quyền duyệt, chuông hoặc hàng đợi cá nhân.
- Migration `20261230163000_quyen_tao_va_xem_dntt` dùng bảng phân quyền hiện có, cấp quyền tạo một lần cho DEFAULT và ghi lịch sử. Khi khởi tạo DEFAULT mới cũng cấp quyền tạo. Giữ liên kết `ACCOUNTING_REQUEST VIEW` cũ cho `CHO_KIEM_TRA`, bỏ khỏi ma trận cấp mới và không chuyển thành quyền xem toàn bộ.

Người lập sửa hồ sơ ở Nháp hoặc Cần bổ sung. Trưởng phòng lấy từ phòng người lập. Khi chính trưởng phòng lập phiếu, họ nhận lại phiếu trong **Chờ tôi duyệt** và xác nhận lần thứ hai trước khi chuyển Kế toán. Kế toán, kế toán trưởng, Giám Đốc Tài Chính và Tổng Giám Đốc dùng bốn quyền riêng ở trang Vai trò. Hàng đợi và chuông bao gồm cả người lập khi họ có quyền duyệt bước hiện tại. Mỗi lần chuyển cấp cần một quyết định riêng. Máy chủ khóa bản ghi, kiểm tra phiên bản, ghi quyết định và báo người nhận trong cùng giao dịch.

Tệp PDF, JPG/PNG, DOCX và XLSX tối đa 10 MiB mỗi tệp ở `var/accounting-requests/`. Sao lưu DB và kho tệp cùng nhau. Tổng tiền đề nghị lưu độc lập với tổng bảng kê.

### Thiết kế xét duyệt và thực chi cho giai đoạn tiếp theo

Đề nghị bắt đầu ở **Nháp**. Với phương án có bước duyệt, khi gửi, hồ sơ chuyển sang **Chờ duyệt** và giao người xử lý theo phân công đã chốt. Khi trả bổ sung, người lập gửi lại trên cùng mã. ĐNTT dùng thứ tự sáu vai trò đã chốt ở phần A. Trạng thái thực chi được tính từ phát sinh tiền. Các thao tác chạy ở trang chi tiết và Server Action của Kế toán.

| Hành động | Kiểm tra ở máy chủ |
| --- | --- |
| Lập/xem hồ sơ, kiểm tra và duyệt | Dùng quyền Kế toán cho từng hành động và phạm vi công ty. Người lập được sửa khi nháp/cần bổ sung. Kiểm tra hoặc duyệt đòi hỏi đúng người được giao, đúng trạng thái và lần trình còn hiệu lực. Danh sách, chi tiết và thao tác qua URL đều kiểm lại ở máy chủ. |
| Quản lý SOP, xem sổ nghiệp vụ, xác nhận thu/chi | Các quyền này cấp riêng tại `/roles`. Nhân viên xem khoản của mình, kế toán xem sổ trong phạm vi được giao. Người giữ phiếu thu/chi có quyền xác nhận được xem căn cứ cần thiết trên đề nghị dù chưa tham gia xét duyệt. Áp dụng cùng phạm vi cho bảng tổng, chi tiết, tệp và liên kết từ chuông. |
| Chứng từ | Tải tệp lên đề nghị khi lập nháp hoặc bổ sung. Máy chủ Kế toán cấp quyền xem/tải qua phiên đăng nhập và quyền đọc đúng hồ sơ; chia sẻ liên kết vẫn kiểm lại quyền này. Sau trình, bổ sung tệp bằng bản mới và giữ tệp của lần trình trước. MVP xác nhận thu/chi bằng số và ngày chứng từ. Nếu M0 yêu cầu tải bằng chứng tiền thực tế, dùng cùng bảng tệp, thêm FK đến phát sinh thuộc cùng đề nghị và quyền tải của người ghi nhận. |
| Thông báo | Gửi, trả bổ sung, giao thu/chi và xác nhận thu/chi là các sự kiện của Kế toán. Gửi chuông cho người được giao hoặc người lập tùy sự kiện. Bổ sung nguồn Kế toán vào ràng buộc nguồn của chuông chung, gắn ID đề nghị và sự kiện vào thông báo, chống gửi lặp theo sự kiện và tài khoản. Nhấn thông báo mở đúng đề nghị trong Kế toán và kiểm lại quyền. [Quy tắc chuông chung](../../.agents/rules/PROFILE-DASHBOARD-RULES.md#thông-báo-theo-tài-khoản-cho-mọi-phân-hệ) |

Server Action Kế toán dùng Prisma trực tiếp. Lưu nháp tạo một đề nghị kế toán. Trình, trả bổ sung và duyệt kiểm tra phiên bản để ngăn hai người xử lý cùng một lượt. Duyệt ĐNHƯ lần cuối khóa **khoản ứng gốc trước, ĐNHƯ sau**, đọc lại số dư và trạng thái dưới khóa, rồi ghi quyết định, cấn ứng, phiếu chênh lệch nháp, lịch sử và thông báo trong cùng transaction. Chặn tranh chấp giữa quyết toán cuối và ĐNHƯ còn đang xử lý cho cùng khoản; trả thông tin để người dùng giải quyết hồ sơ treo. Sự kiện duyệt có khóa duy nhất cho lần cấn và lệnh tạo nháp tương ứng; xác nhận thực thu/chi có mã yêu cầu duy nhất theo công ty. Cho phép nhiều giao dịch thực khác nhau với tổng không vượt số còn lại. Đính chính số đã xác nhận bằng giao dịch đảo có tham chiếu và lý do, kiểm tra các khoản đã phân bổ trước khi đảo. Không xóa giao dịch đã vào sổ.

Ở M0, kiểm tra một chứng từ tiền thực tế có dùng chung cho nhiều hồ sơ hay không. Đề xuất pilot mỗi chứng từ tiền gắn một nghĩa vụ. Kiểm tra trùng theo định danh giao dịch ngân hàng trong tài khoản nguồn hoặc định danh phiếu quỹ trong sổ tương ứng, kể cả khi hai người gửi hai mã yêu cầu khác nhau. Nếu thực tế thanh toán gộp, phải chốt cách phân bổ chứng từ trước khi đưa trường hợp này vào pilot.

### Checklist triển khai và kiểm chứng

- [x] Đã chốt ranh giới phân hệ Kế toán độc lập và lập [từ điển trường](#tu-dien-truong). Bảng SOP, ĐNTT, bảng kê và tệp đã có. Trường mở rộng cho xét duyệt/ứng và bảng phát sinh tiền nằm trong thiết kế.
- [x] **M0 / xem thử giao diện.** Đã dựng [ba phiếu minh họa trên máy](../../outputs/tai-chinh-ba-phieu-20261208/ba-phieu-de-nghi.html) để Kế toán góp ý trước M2–M4 và tập hợp [ảnh giao diện do các đơn vị công bố](../../outputs/tham-khao-ho-so-tai-chinh-20261208/index.html) để đối chiếu trường người lập phải nhập. Trên bản mẫu Sao Đỏ ở chiều rộng 320, 390 và 1024 px, đã kiểm tra chuyển phiếu, cộng dòng thanh toán và đối chiếu khoản ứng 10 triệu với chi phí 7, 10 và 11 triệu, gồm trường hợp giữ dư khi quyết toán từng phần. Nút Gửi duyệt thử mô phỏng trạng thái ngay trên bản mẫu.
- [ ] **M0 / A0.** Chọn hồ sơ thử và sổ đối chiếu. Chốt các giả định ở A, việc duyệt nội bộ cho từng loại hồ sơ, quyền ghi thu/chi, chứng từ tối thiểu và ngày bắt đầu sổ. Với hồ sơ thật, thống nhất nơi duyệt chính thức để tránh duyệt hai lần.
- [x] **M1 / danh mục SOP.** Migration `20261207160000_sop_ke_toan` đã chạy trên DB phục hồi thử và DB local Sao Đỏ. Bộ nguồn ban đầu có 32 mã thuộc 22 nhóm. Danh mục dùng hai định nghĩa quyền SOP tại /roles. Backup trước áp dụng lưu tại `outputs/accounting-sop-m1/pre-apply.dump`. DB thử đã kiểm tra khóa khác công ty, sai loại liên kết và sửa phiên bản đã phát hành.
- [x] **M1 / đối chiếu dữ liệu và quyền.** Đã đối chiếu workbook, quyền chỉ xem, quyền bị thu hồi giữa lúc chỉnh và hai người sửa đồng thời trên DB thử. SD-NV04 hiển thị Nợ 6428, Có 141, GE3017, SLA, mã SOP và bộ chứng từ. Đã kiểm các trường nguồn và giao diện mobile 390 px.
- [x] **M1 / tải mẫu Omega.** Đã cài bốn file trống cho công ty Sao Đỏ và kiểm đủ mã trên 32 SOP. Kiểm thử qua trình duyệt bằng quyền Xem tải được bốn tệp Excel từ danh mục và GE3017 từ SD-NV04 trên màn hình 390 px. Đã mở lại từng tệp để so tên sheet, tiêu đề, thứ tự, độ rộng cột và định dạng với workbook nguồn. Tải sai mã, thiếu quyền hoặc sang công ty chưa cài đều bị chặn. Việc import vào phần mềm Omega thực tế chưa được thử.
- [x] **M1 / sắp xếp danh mục.** Trên trình duyệt đã kiểm tra sắp xếp danh mục SOP và hai cột biểu mẫu Omega bằng chuột và bàn phím. Tìm GE3017 trả về 12 SOP. Xóa bộ lọc giữ thứ tự đã chọn. Từ bảng Omega đã tải và mở đúng cả bốn tệp Excel. Ở chiều rộng 390 px, bảng Omega hiển thị trọn ba cột và nút tải.
- [x] **M1 / lưu và phát hành ngay.** Đã sao lưu, phục hồi thử và áp dụng migration `20261207180000_luu_va_phat_hanh_sop`. Trên DB Sao Đỏ, đối chiếu đủ 32/32 mẫu v1 đang phát hành với workbook, 0 bản nháp, 6 liên kết đúng và 0 tuyến phân công tự gán. Chạy lại lệnh nhập giữ nguyên lô đã phát hành. Bản sao lưu trước khi cập nhật nằm tại `outputs/accounting-sop-publication/before-publish-1796638371509.dump`.
- [x] **M1 / kiểm thử biểu mẫu.** Trình duyệt trên DB riêng xác nhận lọc đúng 14 mẫu nghiệp vụ khác, mở để sửa, tạo bằng một nút Lưu và quyền chỉ xem. Sửa NV05 tự cập nhật hai mẫu hoàn ứng và hai mẫu tạm ứng, giữ được liên kết các bản cũ và chặn lượt lưu từ form đã mở trước đó. Kiểm thử tích hợp xác nhận lưu nội dung giống nhau giữ phiên bản, xử lý nháp cũ và hoàn tác toàn bộ khi có xung đột. TypeScript, ESLint phạm vi và 18 kiểm thử đơn vị đạt.
- [x] **M1 / chỉnh mẫu trên form.** Kiểm thử trên DB riêng xác nhận đổi mã Omega cập nhật nút tải ngay, cả bốn tệp mở đúng sheet, lưu NV01 từ GE3022 sang GE3044 rồi tải lại giữ đúng mã. Hai ô nội dung dài tự giãn và thu theo văn bản trên desktop và ở 390 px. Lưu một bước tham khảo vào NV30 chỉ cập nhật SOP, không phát sinh hồ sơ Quy trình, công việc hay thông báo.
- [x] **M1 / cột biểu mẫu và chứng từ.** Trên trình duyệt, cả 32 dòng hiển thị đúng danh sách chứng từ đã lưu. Đã kiểm tra tìm theo BMKT 0106, sắp xếp hai chiều, mở chi tiết và cuộn ngang trên điện thoại 390 px.
- [x] **M1 / liên kết SOP tùy chọn.** Migration `20261208090000_lien_ket_sop_tuy_chon` đã kiểm trên bản phục hồi và áp dụng trên DB Sao Đỏ. Dữ liệu 32 SOP và sáu liên kết khớp nguyên bản trước và sau khi cập nhật. Kiểm thử tích hợp xác nhận lưu khi trống, gắn từng nhánh, bỏ liên kết và giữ phiên bản cũ. Trên trình duyệt, mẫu tạm ứng và hoàn ứng đều phát hành được khi công ty chưa có mẫu đích. Mở lại ngay sau khi lưu hiển thị đúng phiên bản mới. Máy chủ và DB kiểm tra các đích đã chọn. Bản sao lưu nằm trong `outputs/accounting-optional-links-20261208/`.
- [ ] **M1 / A1 vận hành.** Kế toán chốt người phụ trách các bước xử lý đề nghị cho đợt thí điểm. Khi có hồ sơ ở M3–M4, kiểm lại tình huống phát hành SOP mới giữa ngày chi ứng và ngày lập hoàn ứng.
- [x] **M2 / nhà cung cấp và thanh toán.** Danh mục thật tại `/accounting/suppliers`, một bảng `ke_toan.nha_cung_cap` và FK tùy chọn trên ĐNTT. [Từ điển trường](../DATABASE-DICTIONARY.md#danh-mục-nhà-cung-cấp). Dùng quyền SUPPLIERS MANAGE để cập nhật danh mục. Phiếu giữ cặp tài khoản–ngân hàng đã chọn. Khi nhập số tiền từ 5 triệu, form chọn chuyển khoản. Máy chủ kiểm tra ngưỡng khi lưu, gửi và duyệt. Hai ô số tiền đề nghị và thành tiền bảng kê dùng dấu chấm nhóm nghìn. AI tiếp tục đọc thông tin hóa đơn cho phiếu nhập tay, người lập có thể dùng danh mục để xác nhận tài khoản thụ hưởng. Đã phục hồi backup trên DB thử trước khi áp dụng. Prisma xác nhận schema khớp. Kiểm thử bao phủ ngưỡng 4.999.999/5.000.000, cặp sai, số 0 đầu, quyền sửa và cách ly công ty. Trên Chrome đã tạo nhà cung cấp, nhập 5.666.434 đồng, đổi sang tài khoản thứ hai, lưu và mở lại phiếu. Bản sao lưu trước migration ở `outputs/dntt-suppliers/`.
- [x] **M2 / ưu tiên thanh toán.** SOP và dự án tùy chọn cả khi lưu nháp lẫn gửi. Danh sách và bản xem phiếu hiển thị độ ưu tiên. Hạn xuất hiện sau khi Tổng Giám Đốc duyệt, theo ngày lịch Việt Nam: Thông thường +7, Gấp +5, Khẩn cấp +3. Phiếu cũ mặc định Thông thường, phiếu đã duyệt còn thiếu hạn lấy ngày duyệt từ lịch sử. Đã kiểm tra trên Chrome việc lưu và mở lại phiếu Gấp khi bỏ trống cả hai trường. Kiểm thử tích hợp bao phủ trình phiếu trống SOP qua sáu vai trò, hạn sau lần duyệt cuối và cả ba mức khi qua giao thừa theo giờ Việt Nam. Bản sao lưu trước migration nằm trong `outputs/dntt-priority/`.
- [x] **M2 / đọc hóa đơn nhà cung cấp.** [Luồng đọc hóa đơn](../../src/lib/payment-invoice-extraction.ts) giữ một lượt cho bộ chứng từ trong giới hạn. Đọc các tệp ngay trên phiếu trước khi lưu nháp, dùng danh mục SOP thanh toán đã phát hành cùng công ty. Người lập có thể giữ, thay hoặc bỏ gợi ý SOP. Kiểm thử tích hợp dùng phản hồi AI mô phỏng cho số tài khoản có số 0 đầu, nhiều tài khoản, mã SOP ngoài danh mục và đọc tệp trước khi có mã phiếu. Đã thử trên Chrome việc điền SOP, đối chiếu số tiền, gỡ hóa đơn, đổi người hưởng và mở bản xem trước.
- [x] **M2 / rà soát và duyệt.** Bản xem nhẹ hiển thị bảng kê, QR và chứng từ trong cùng trang. Hai mẫu Word dùng để in sau duyệt. Máy chủ chỉ cho trình phiên bản hiện tại khi số tiền bằng tổng các hạng mục hợp lệ. Đã thử duyệt, trả bổ sung, trình lại, liên kết quy trình nghiệm thu đã hoàn thiện và chặn liên kết hồ sơ nháp hoặc ngoài quyền xem trên DB kiểm thử. Chrome đã mở phiếu và đọc chứng từ PDF nhiều trang bằng cuộn ngay trong trang, kiểm tra không gọi bản in khi xem, chặn lệch tiền, sửa và gửi lại. Kiểm thử tích hợp trên DB riêng đã kiểm phạm vi in của người lập và bốn cấp, chặn người ngoài, kiểm thứ tự trang trong bộ gồm phiếu, PDF, ảnh, Word và bảng tính đính kèm. Đọc chứng từ dùng tin nhắn yêu cầu JSON rõ ràng kể cả khi phiếu chỉ đính kèm ảnh hoặc PDF. Kiểm thử yêu cầu gửi đi dùng phản hồi AI mô phỏng.
- [x] **M2 / đề xuất giao diện và mẫu phiếu.** Đã lập [đề xuất giao diện](#đề-xuất-giao-diện-đntt-để-kế-toán-góp-ý-trước-m2) và ghi nhận [mẫu xuất ĐNTT và hai template Word](#phieu-dntt). Đã đồng bộ chức danh Tổng Giám Đốc trên tiến trình, trạng thái chờ duyệt, quyền ĐNTT và ô ký cuối phiếu. Đã đối chiếu ô ký cuối trên Chrome cho luồng 5 và 6 bước, hai hình thức thanh toán trong Word, và cập nhật ba bản Word minh họa cũ sang “Tổng Giám Đốc”. Tài khoản phụ trách và điều kiện hoàn thiện hồ sơ cần chốt trước thí điểm.
- [x] **M2 / ĐNTT và SOP trên chat.** Có tra cứu, mở phiếu, lập nháp từ tệp đã gửi, trình/duyệt/trả và mở/sửa SOP. Khi xác nhận, máy chủ kiểm lại chủ hội thoại, quyền hiện tại, phiên bản và trạng thái. Biên nhận tạo nháp lưu mã phiếu cùng giao dịch tạo phiếu và sao chép chứng từ. Mở lại thẻ sẽ đọc bản ghi Kế toán hiện tại. Sửa, thêm/gỡ tệp và trình từ thẻ chỉ áp dụng cho đúng phiếu đã lưu, theo phiên bản đang xem và trạng thái hội thoại. Kiểm thử tích hợp trên PostgreSQL riêng đã kiểm lưu tệp, hoàn tác khi tệp mất, chặn sai quyền hoặc phiên bản cũ, gửi lặp, trình/duyệt/trả và phát hành SOP. Trên Chrome, phiếu thử 900.000 đồng thiếu bảng kê đã chặn gửi. Người lập mở lại phiếu từ lịch sử chat, bổ sung hạng mục và chứng từ, xem lại rồi gửi ngay trong khung bên phải. Khi mở lại trên màn hình 390 × 844, phiếu hiển thị trạng thái chờ trưởng phòng. CSDL ghi nhận một lượt trình và một thông báo cho trưởng phòng. [Kiểm thử tích hợp](../../tests/integration/payment-request.test.cjs) · [Kiểm thử Chrome](../../tests/e2e/ai-payment.spec.ts)
- [x] **M2 / lập và tiếp nhận.** Có danh sách cá nhân, lưu nháp, bảng kê, chứng từ riêng, trình duyệt và in A4. Đã sao lưu phân quyền, thử trên bản sao và áp dụng DB phát triển. Giữ 156 liên kết cũ, thêm một quyền tạo cho DEFAULT (73 tài khoản), chưa cấp quyền xem toàn bộ cho vai trò nào. Kiểm thử tích hợp xác nhận phạm vi công ty, bảo vệ nháp và chứng từ, phân biệt xem với duyệt, thu hồi quyền tạo và mở lại phiếu trong chat. Chrome đã kiểm tra ma trận, danh sách đã trình và chuyển hướng khi mở liên kết lập mới thiếu quyền. Đã thử lập, sửa, gửi trong chat và mở lại ở 390 px với dữ liệu đọc hóa đơn mô phỏng. Chỉ ghi một lượt trình và một thông báo cho Trưởng phòng.
- [x] **M2 / kiểm chứng DB và phạm vi hồ sơ.** Kiểm thử trên DB khôi phục đã xác nhận khóa sửa nháp đồng thời, gửi lặp, tệp riêng, quyền theo công ty/người lập, chuông theo phiếu và việc thu hồi quyền. Đã kiểm chữ số 0 đầu tài khoản, bảy hạng mục, quyền in theo người đọc và việc chặn xuất bản dở dang. [Kiểm thử tích hợp](../../tests/integration/payment-request.test.cjs)
- [x] **M2 / trình duyệt.** Chrome trên desktop và mobile 390 px đã mở từ tổng quan, lập nháp, thêm chứng từ khi gửi và tải lại đúng nội dung tệp. Tài khoản tiếp nhận xem được hồ sơ đã gửi, đồng nghiệp không có quyền mở tệp. [Phiếu PDF kiểm thử cục bộ](../../outputs/dntt-ui-qa/phieu-de-nghi-thanh-toan.pdf)
- [x] **M2 / giảm nhập liệu.** Đầu phiếu hiển thị người lập và phòng ban. Người lập là bên thụ hưởng mặc định, hình thức mặc định là tiền mặt. Đã kiểm tra trên Chrome các giá trị mặc định và bản nháp chuyển khoản có người nhận riêng. Kiểm thử tích hợp trên DB riêng xác nhận có thể gửi khi để trống nội dung chung, ghi đúng người nhận mặc định và tiền mặt.
- [x] **M2 / bố cục ĐNTT và tiến trình xử lý.** Phiếu dùng lề chung của workspace, vùng nhập gọn và tiến trình dọc. Đã kiểm tra trên Chrome với dữ liệu thử cho phiếu mới, nháp và đã gửi ở chiều rộng 1.440, 1.024, 390 và 320 px. Đã đối chiếu bước hiện tại, ngày gửi và trường hợp phiếu gửi trực tiếp chưa có quyết định của trưởng phòng. Đã kiểm tra căn lề, mở tiến trình trên màn hình hẹp và thêm dòng. [Ảnh phiếu mới](../../outputs/dntt-workspace/new-1440.png) · [Ảnh phiếu đã gửi](../../outputs/dntt-workspace/sent-1440.png)
- [x] **M2 / bước Giám Đốc Tài Chính.** Quyền `PAYMENT_CFO MANAGE` tại Vai trò cho phép duyệt hoặc trả bổ sung đúng bước sau Kế toán trưởng. Hộp việc, chuông, tiến trình và hai mẫu in dùng cùng thứ tự. Đã phục hồi bản sao lưu, kiểm tra migration giữ nguyên trạng thái các hồ sơ, rồi áp dụng trên DB phát triển. Kiểm thử tích hợp xác nhận hàng đợi, chặn duyệt sai cấp, xử lý thiếu người nhận, hạn thanh toán và bản in năm/sáu ô. Đã kiểm tra thao tác cấp quyền và bố cục hai mẫu Word. Khi mở mới trên Chrome, khung ký trên phiếu và tiến trình đều có sáu chức danh đúng thứ tự tại bước Kế toán trưởng. Ở bước Giám Đốc Tài Chính, ô ký thứ năm còn trống trong khi chờ xác nhận.
- [x] **M2 / trưởng phòng tự lập phiếu.** Kiểm thử tích hợp xác nhận người phụ trách phòng nhận thông báo và thấy phiếu mình lập trong hàng chờ. Hai thao tác gửi và duyệt ghi hai vai trò trong cùng lần trình. Tới bước Kế toán, chỉ tài khoản khác có quyền mới duyệt được.
- [ ] **M2 / A2 vận hành.** Gán bốn quyền duyệt, kiểm tra trưởng phòng, đối chiếu kết quả đọc hóa đơn thật và nghiệm thu hồ sơ thí điểm. Ghi thực chi và thanh toán nhiều đợt thuộc mốc sau.
- [ ] **M3 / A3.** Bổ sung cấp ứng, người nhận, hạn và truy vấn sổ. Lập hai khoản ứng cho cùng một người và một khoản cho người khác. Đối chiếu số dư trước/sau giải ngân, tổng theo người và bộ lọc ngày.
- [ ] **M4 / A4.** Bổ sung FK phiếu gốc, cấn ứng và chứng từ chênh lệch. Chạy ca 7/10/11, quyết toán từng phần rồi chốt, cắt giảm chi phí, thu/chi một phần và hồ sơ bị trả. Thử chốt đợt được duyệt 0 chi phí để thu lại toàn bộ ứng, so với hồ sơ bị từ chối. Thử hai tài khoản quyết toán cùng khoản, ghi cùng chứng từ quỹ, lỗi ghi giữa chừng và đảo giao dịch có phát sinh sau đó.
- [ ] **M5 / A5.** Chạy đối chiếu với phòng thử. Kiểm số dư từng khoản và số còn phải trả tại hai ngày khác nhau, kiểm quyền chéo người/phòng/công ty, tệp và liên kết từ chuông. Kế toán xác nhận sai lệch đã được giải thích trước khi dùng rộng hơn.
- [ ] **M1–M4.** Với mỗi migration bổ sung, sao lưu DB, phục hồi trên DB thử, kiểm FK/index/unique và toàn vẹn dữ liệu hiện có, thử lại sổ M3–M4. Không tự nạp bản mẫu hoặc đưa dữ liệu tài chính vào seed. Khi triển khai thực tế, đồng bộ từ điển DB, namespace, kiến trúc và kết quả kiểm chứng tại mốc tương ứng.
