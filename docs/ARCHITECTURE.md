# TÀI LIỆU KIẾN TRÚC TỔNG THỂ & SỔ BỘ THƯ VIỆN

## Ranh giới phân hệ trong một ứng dụng

SDG ERP dùng kiến trúc **Modular Monolith**. Các phân hệ dùng chung ứng dụng Next.js, Prisma và PostgreSQL. Mỗi phân hệ giữ quy tắc và quyết định ghi dữ liệu của mình. Namespace phục vụ tổ chức bảng. Xem [quy tắc Backend mục 1.2](../.agents/rules/BACKEND-RULES.md#12-ranh-giới-phân-hệ-và-mã-nguồn-dùng-chung) và [phạm vi đã kiểm tra](plans/MODULE-BOUNDARIES-CHECKLIST.md).

| Nhu cầu | Điểm dùng chung hoặc bên cung cấp |
| --- | --- |
| Ngày và tiền | `src/lib/shared/date.ts` phân biệt ngày lịch UTC với ngày tại Việt Nam. `src/lib/vietnamese-money.ts` định dạng VND. Khấu hao và hạn xử lý vẫn thuộc phân hệ sử dụng. |
| Tệp và biểu mẫu | Trong `src/lib/shared/`, kiểm tra đầu vào và giới hạn tệp, ZIP, đọc tài liệu, worker, thiết lập in Excel, ONLYOFFICE, QR trong Word, xuất và xem PDF dùng chung. Liên kết hồ sơ trên văn bản dùng `employeeProfilePath` tại `src/lib/employee-link.ts`. Tách riêng các tệp cần Node khỏi mã trình duyệt. Từng phân hệ tự kiểm tra quyền, mẫu, nội dung QR, đường dẫn, nơi lưu, phiên chỉnh sửa và phát hành. |
| Xác thực và phân quyền | `session-types.ts` khai báo thông tin phiên, `role-catalog.ts` sở hữu cấp quyền, `support-task-permissions.ts` công bố `TASK_ACTIONS`, `TaskAction`, `TASK_LABELS`, `taskActions` và `canTask` của Công việc. `auth.ts` tiếp tục cung cấp kiểu cho các bên gọi. |
| Vị trí và tra cứu | `location-tree.ts` cung cấp `isLocationBranchActive`. `employee-directory-search.ts` cung cấp `matchesDirectoryEntry` để khớp từ khóa trên dữ liệu đã được phép xem. Kiểu và dữ liệu biểu mẫu nằm tại `src/lib/` theo chủ nghiệp vụ. |
| Chuyển trang và thông báo | `task-navigation.ts`, `annual-plan-navigation.ts` và `workflow-navigation.ts` giữ quy ước URL từng phân hệ. `return-navigation.ts` kiểm tra đường quay lại. `notification-navigation.ts` chọn đích theo nguồn. `src/actions/notification.ts` cung cấp `getNotificationPulse`, `getAccountNotifications`, `markNotificationRead` theo tài khoản. `notification-access.ts` kiểm tra quyền xem thông báo. Trang đích kiểm tra lại quyền. |
| Giao diện ghép nhiều phân hệ | `src/components/layout/` chứa khung Bàn làm việc, điều hướng và chuông. Thành phần báo lỗi khi đọc dùng chung tại `src/components/ui/read-error.tsx`. |

**Ví dụ về tích hợp được phép.** Khi chuyển PC từ bàn A sang bàn B, [bảng vị trí 3D](../src/components/office-3d/building/RoomPointPanel.tsx) dùng [LocationAssets](../src/components/locations/LocationAssets.tsx). Phân hệ [Tài sản](../src/actions/asset.ts) cung cấp `getAssetLocationCandidates` để tra cứu và `assignAssetLocation` để gán, chuyển hoặc bỏ vị trí. Tài sản kiểm tra quyền quản lý, công ty, vị trí đích và phiên bản dữ liệu, cập nhật liên kết vị trí và ghi lịch sử trong giao dịch. Người sử dụng máy giữ nguyên. Việc đổi người sử dụng thuộc nghiệp vụ cấp phát riêng.

**Kiểm tra tự động.** [Quy tắc ESLint cục bộ](../scripts/eslint-module-boundaries.mjs) kiểm tra hai chiều phụ thuộc bị cấm theo [cấu hình](../eslint.config.mjs). Backend không lấy mã từ `src/components`. Thư mục `src/lib/shared` chỉ dùng mã nội bộ cùng thư mục và thư viện nền tảng hoặc bên ngoài. Kiểm tra áp dụng cho các đường dẫn tĩnh nhận diện được, gồm kiểu, xuất lại, `require` và `import()`. Quyền nghiệp vụ, câu SQL, đường dẫn ghép khi chạy và quyền sở hữu từng hàm vẫn cần đối chiếu khi duyệt mã.

Tham khảo [Spring Modulith về biên mô-đun và chu trình](https://docs.spring.io/spring-modulith/reference/verification.html) và [ESLint về quy tắc cục bộ](https://eslint.org/docs/latest/use/configure/plugins#configure-a-local-plugin). Phạm vi thư mục kiểm tra là quy ước riêng của SDG ERP.

Các trang minh họa Kinh doanh, Kế toán và BQL dùng chung route `src/app/(dashboard)/demo/[...path]/page.tsx`. Menu và trang tra cùng danh mục tại `src/lib/demo-modules.ts`. [Phạm vi bản mẫu](plans/DEPARTMENT-DEMO-CHECKLIST.md)

Danh mục nhà cung cấp mở tại `/accounting/suppliers`, từ menu Tài chính hoặc mục Nhà cung cấp cũ. Server Actions ở `src/actions/accounting-supplier.ts` lưu danh mục trong schema `ke_toan`. [Kế hoạch và dữ liệu](plans/ACCOUNTING-REQUESTS-CHECKLIST.md)

Quản lý SOP của Kế toán mở tại `/accounting/sops` từ menu và tổng quan Kế toán theo quyền. Trang gọi `src/actions/accounting-sop.ts`, lưu phiên bản trong schema PostgreSQL `ke_toan`. Công cụ `scripts/import-accounting-sops.ts` đọc workbook cục bộ để nạp hoặc đối chiếu danh mục lần đầu. [Thiết kế và phạm vi dữ liệu](plans/ACCOUNTING-REQUESTS-CHECKLIST.md#kt-sop)

ĐNTT ở `/accounting/requests`. Route POST `/api/accounting/requests/read-invoices` đọc bộ hóa đơn để điền phiếu trước khi lưu nháp. Route `/api/accounting/requests/[id]/document` điền các trường đánh dấu trong hai mẫu Word ứng dụng tại `src/lib/templates/`. Bản rà soát hiển thị dữ liệu hồ sơ trên web. PDF.js vẽ từng trang chứng từ khi cuộn tới. Khi người có quyền đọc in hồ sơ đã duyệt, LibreOffice tạo phiếu từ Word và pdf-lib ghép chứng từ theo thứ tự. Bản chuyển Office và PDF cuối được dùng lại trong bộ nhớ tiến trình (tối đa 32 MiB), sau khi kiểm tra quyền. Next đóng gói các mẫu trống. Chứng từ riêng ở `var/accounting-requests/` cần sao lưu cùng PostgreSQL. [Dữ liệu, quyền và luồng ĐNTT](plans/ACCOUNTING-REQUESTS-CHECKLIST.md)

Tệp mẫu Omega của Kế toán nằm trong `var/accounting-omega-templates/<company-id>/`. Trên máy chạy ứng dụng, cài bộ gốc bằng `npx tsx scripts/install-accounting-omega-templates.ts <company-id> <workbook.xlsx>` hoặc phục hồi thư mục riêng này từ bản sao lưu. Route `/api/accounting/omega-templates/[code]` phục vụ tệp theo công ty và quyền xem SOP. [Công cụ cài đặt](../scripts/install-accounting-omega-templates.ts)

## Hợp đồng PC01

[Thao tác trên hồ sơ](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#dung-ho-so) dùng `ContractLifecycleMenu.tsx` ở Sổ và chi tiết. `src/actions/contract-lifecycle.ts` kiểm tra quyền người lập tại thời điểm ghi và đóng lượt, hạn, chuông trong một giao dịch. [Rút và khôi phục ý kiến](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#xoa-y-kien) dùng `src/actions/contract-review.ts` và bảng ý kiến hiện có.

[Tài liệu kèm theo](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#tai-lieu-kem-theo) dùng `src/components/contracts/ContractAttachments.tsx` cho cả hai lối tải lên. `src/actions/contract-attachments.ts` ghi vào kho riêng và bảng tệp hiện có. `src/lib/contract-attachments.ts` xác định lượt và loại bản xem. `src/lib/contract-attachment-preview.ts` dùng LibreOffice để dựng PDF cho DOCX, XLSX. Route tải tệp hợp đồng phục vụ bản gốc và bản xem của tài liệu còn hiệu lực.

[Pháp chế sửa trên máy](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#lam-viec-word-phap-che) ở lượt đầu và các lượt thẩm định lại dùng `ContractLegalWordMenu.tsx`, `src/actions/contract-legal-word.ts`, `src/lib/contract-legal-state.ts` và `src/lib/contract-legal-word.ts`. `src/lib/contract-word-revisions.ts` bật Track Changes trên bản cấp và áp dụng toàn bộ dấu sửa trên bản sao khi nộp. Bản cấp, tệp nộp và nháp đã xử lý dùng kho tệp hiện có, gắn với [lượt Pháp chế](../prisma/migrations/20261222094200_pc01_tham_dinh_lai_word/migration.sql). `rolesInScope` trong `src/lib/contract.ts` xác định thứ tự thẩm định lại cho cả thao tác chuyển lượt và giao diện. `src/lib/contract-word-preview.ts` xử lý liên kết và trường email trên bản sao trước khi kiểm tra và dựng PDF.

Sổ và chi tiết tại `src/app/(dashboard)/contracts/`, thành phần trong `src/components/contracts/`. `ContractNegotiation.tsx` hiển thị thao tác thương thảo và từng phiếu. `ContractNegotiationChanges.tsx` đối chiếu các đoạn do người lập sửa. `src/actions/contract-negotiation-draft.ts` dựng nháp từ cặp tệp đã chốt, dùng lại bộ xử lý Word/PDF của `src/lib/contract-review-copy.ts`. `src/lib/contract-negotiation-anchors.ts` kiểm tra dấu trang được LibreOffice xuất sang PDF và đo lại các vùng chữ sau dàn trang. `ContractActionDialog.tsx` xác nhận quyết định. Đọc hồ sơ bằng `src/lib/contract-queries.ts` theo phạm vi tại `src/lib/contract-access.ts`. Server Action `src/actions/contract.ts` lập và sửa thông tin nháp. Schema PostgreSQL `hop_dong` dùng chung kết nối ERP. [Thiết kế dữ liệu PC01](THIET-KE-HOP-DONG.md) · [Lộ trình](LO-TRINH-HOP-DONG-PC01.md).

Các Server Action `src/actions/contract-files.ts`, `contract-ai.ts` và `contract-review.ts` xử lý văn bản, gợi ý thông tin và các lượt trình, duyệt. Phân cấp ở `src/lib/contract-approval.ts`. `src/lib/contract-negotiation.ts` xác định người thẩm định lại, bốn vai trò đồng duyệt và các phiếu hiện hành theo đợt và bản trình. Lượt chờ dùng chung chuông và Bàn làm việc. [Migration giai đoạn 2](../prisma/migrations/20261218083000_pc01_thong_bao_va_ai/migration.sql) mở rộng nguồn thông báo và cấu hình tác vụ AI, giữ nguyên năm bảng PC01.

[Luồng duyệt nội bộ KHĐT](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#chon-luong-khdt) lưu trên nháp, mặc định theo quản lý nhân sự. Lựa chọn **Qua Ban QLDA** dùng [hai quyền riêng](../prisma/migrations/20261219090000_pc01_khdt/migration.sql). Trình lại theo lịch sử đợt đầu. [Quy tắc phiên bản](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#phien-ban-nghiep-vu) giữ ID cũ, hiển thị từ V0. Việc chốt bản đi thương thảo kiểm tra chuỗi tệp do ERP tạo từ đề xuất.

[Xác nhận chỉnh sửa và xuất PDF](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#xac-nhan-pdf) dùng `ContractInlineSuggestion.tsx` và `ContractReviewPanel.tsx` để đối chiếu từng đoạn. `ContractNegotiation.tsx` gửi một yêu cầu xác nhận. `src/lib/contract-review-copy.ts` lấy toàn bộ chỉnh sửa từ bản đã trình, chuẩn bị tệp ngoài giao dịch và kiểm tra lại trước khi ghi nguyên nhóm. `contract-word-suggestion.ts` dùng văn bản và vị trí trên PDF để phân biệt câu trùng, cập nhật bản sao DOCX qua JSZip và XML DOM rồi kết xuất bằng LibreOffice. `contract-pdf-suggestion.ts` dùng `pdfjs-dist`, `pdf-lib` và `@pdf-lib/fontkit` để đối chiếu và thay chữ trên bản sao PDF. Với nguồn chứa trường ký, chỉ xuất tệp riêng chưa ký khi tách được dấu ký an toàn. Tệp gốc khóa từ khi lưu. Giữ khóa đường ghi vào bản gốc và quyết định từng mục của tab cũ.

[QR tra cứu bản thương thảo](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#qr-thuong-thao) dùng `src/lib/contract-negotiation-pdf.ts` và `contract-pdf-qr.ts` với pdf-lib, PDF.js, @napi-rs/canvas và qrcode đã có. QR dùng địa chỉ ERP của yêu cầu tải. Để quét trên thiết bị khác, cần xuất tệp từ địa chỉ ERP thiết bị đó truy cập được. `contract-link.ts` định dạng liên kết, `qr-return-path.ts` giới hạn đích quay lại sau đăng nhập hoặc đổi mật khẩu cho QR Tài sản và Hợp đồng.

[Ký nháy và bàn giao](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#ky-nhay) dùng `ContractSigning.tsx`, `src/actions/contract-sign.ts` và `src/lib/contract-sign-pdf.ts`. Bản in cần phông Times New Roman trên máy chủ và địa chỉ ERP dùng chung tại thời điểm ký. PDF đã in dùng ID tệp riêng, lưu trong kho hợp đồng. `src/lib/contract-turns.ts` dùng chung cho nhật ký, chuyển bước và chuông PC01. Giai đoạn 5 dùng lại thư viện và năm bảng hiện có.

[Đối chiếu và lưu trữ](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#doi-chieu-ban-ky) dùng `src/components/contracts/ContractArchivePanel.tsx`, `ContractArchiveDialog.tsx`, `ContractComparison.tsx` và `src/actions/contract-archive.ts`. `src/lib/contract-archive.ts` liên kết bộ ký nháy, tệp quét và báo cáo trong kho riêng. `src/lib/contract-compare*.ts` đọc PDF và QR, chạy [OCR cục bộ](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md), so từng trang rồi gửi mã dòng và loại cảnh báo cho kết nối CONTRACT_COMPARE. `next.config.ts` đóng gói worker, lõi WASM và dữ liệu tiếng Việt cùng ứng dụng. `src/lib/contract-notices.ts` dùng chuông chung cho báo cáo chỉ xem.

`src/lib/contract-preview.ts` chạy LibreOffice qua [Next.js after](https://nextjs.org/docs/app/api-reference/functions/after) khi nháp Word cũ thiếu bản xem. Máy chủ cần cho tác vụ nền chạy sau phản hồi. Trang hồ sơ, callback và API bản xem đặt `maxDuration` 120 giây. `ContractPreviewSync.tsx` gọi `/api/contracts/[contractId]/preview?fileId=…` để theo dõi, tạo ngay hoặc thử lại. Các tiến trình dùng chung kho tệp. Tệp phụ `<UUID>.preview` trong kho chỉ chứa mã tác vụ tạm hoặc dấu lỗi. Khi máy chủ ngắt giữa chừng, người lập mở lại hồ sơ để tiếp tục sau khi khóa hết hạn. PDF đã lưu trong DB có ưu tiên cao hơn dấu tạm. Không cần dịch vụ hàng đợi riêng.

`src/lib/contract-files.ts` lưu tệp riêng ngoài `public` tại `var/contract-files`, có thể đặt đường dẫn tuyệt đối bằng `CONTRACT_STORAGE_DIR`. Cần quyền ghi cho ERP. Khi sao lưu, khôi phục hoặc triển khai nhiều tiến trình, giữ cùng kho với DB tương ứng, kể cả thông tin phiên cũ trong thư mục `office/`. Chỉ tải qua `/api/contracts/[contractId]/files/[fileId]` sau kiểm tra quyền. Dùng PDF.js, worker tài liệu và LibreOffice để xuất PDF. Khi đối chiếu, [GET tiến độ](../src/app/api/contracts/%5BcontractId%5D/compare-progress/route.ts) đọc dấu tiến độ tạm trong cùng kho, theo công ty, tài khoản, hợp đồng, bản quét và yêu cầu. Dấu này chỉ chứa tiến độ, được dọn cuối lượt và không cần khôi phục khi sao lưu. PC01 chỉ mở ONLYOFFICE cho Word trên bản sao sau khi đã chốt đi thương thảo. Khi nhận bản lưu hoặc nhập lại DOCX, ERP xuất PDF, [so sánh nội dung hai bản Word](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#vi-tri-thuong-thao) bằng `contract-word-compare.ts` và ghi kết quả theo tệp nháp bằng `contract-negotiation-comparison.ts`. Giữ nguyên tệp đã trình, dùng lại cấu hình ONLYOFFICE và kho tệp hiện có.

Đọc DOCX và PDF có lớp chữ tại ERP. Một [Trợ lý Hợp đồng](plans/CONTRACT-MANAGEMENT-CHECKLIST.md#cấu-hình-ai-riêng-cho-hợp-đồng) dùng cấu hình riêng theo công ty. Khi lập mới và rà soát nháp, `contract-ai-context.ts` tách phần mở đầu và các nhóm điều khoản theo bố cục. `contract-ai-clauses.ts` gửi từng phần độc lập cho OpenAI nhận diện và phân loại. [Bảng mã dùng chung](../src/lib/ai-document-identities.ts) chỉ tồn tại trong bộ nhớ của lần đọc để thay các định danh đã nhận diện ở phần tiếp theo. Dữ liệu mới trong phần đang đọc có thể đến OpenAI nguyên văn. `contract-ai-header.ts` đối chiếu nguồn trước khi bổ sung gợi ý. `contract-ai-term-results.ts` tổng hợp tiền, ngày và điều khoản có nguồn. `contract-ai-extract.ts` giữ chức năng đọc cơ bản tại chỗ. [Biểu mẫu hợp đồng](../src/components/contracts/contract-draft-suggestions.ts) chỉ tự bổ sung ô trống chưa sửa và so sánh gợi ý theo từng ô khi thay tệp. Bộ quy tắc `contract-ai-rules.ts` dùng chung với `ContractAiSettings.tsx`. Bước lập nháp chưa bật OCR trên bản quét.

## Kế hoạch năm của phòng ban

Hai trang trong `src/app/(dashboard)/plans/` dùng các thành phần ở `src/components/annual-plans/`. Server Actions ở `src/actions/annual-plan.ts`, kiểm quyền và cập nhật giao dịch ở `src/lib/annual-plan*.ts`. Hai bảng cùng namespace `cong_viec`. Các trang công việc, chuông và Vai trò dùng hạ tầng sẵn có. [Thiết kế và kiểm chứng](plans/ANNUAL-PLANNING-CHECKLIST.md)

## Thư viện chung

Trợ lý đăng ký các công cụ thư viện tại `src/lib/ai-library.ts`. `src/actions/ai-library.ts` tìm tài liệu trong phạm vi tài khoản, đọc bản XLSX đã lưu và xác nhận tạo bản mới. `src/lib/weekly-workbook.ts` chỉnh các ô kỳ trong gói Excel bằng thư viện OOXML/ZIP hiện có. Dùng lại kho tệp, bảng tài liệu, audit và metadata cuộc chat. [Luồng tạo báo cáo tuần](plans/DOCUMENT-MANAGEMENT-CHECKLIST.md#tạo-báo-cáo-tuần-từ-chat)

Khi xem và in phiếu Quy trình, máy chủ dùng LibreOffice cục bộ để tạo PDF từ DOCX đã lưu. Trong kho riêng của công ty, thư mục `previews/` giữ bản PDF theo ID hồ sơ và mã băm của DOCX. Các bản PDF này có thể tạo lại từ bản Word tương ứng. [Thiết kế xem và in phiếu](plans/WORKFLOW-DOCUMENT-QR-CHECKLIST.md#b1-hiện-trạng-và-tái-sử-dụng)

Kho biểu mẫu và phiếu đầu ra của Quy trình nằm tại `var/workflow-documents/`, có thể đặt `WORKFLOW_DOCUMENT_STORAGE_DIR` tới ổ lưu trữ bền vững dùng chung giữa các tiến trình ERP. Mỗi công ty có thư mục mẫu và thư mục phiếu theo ID hồ sơ. Tệp nguồn đính kèm nằm trong `attachments/`, bản in có QR theo từng địa chỉ hồ sơ nằm trong `attachment-prints/`. Sao lưu cả kho này, kho Tài liệu chung và PostgreSQL cùng mốc. Quản trị viên cài bản sao từ Tài liệu chung bằng `npx tsx scripts/install-workflow-output-template.ts <company-id> <document-id>`. Lặp lại cùng nguồn giữ nguyên bản đã cài. [Plan tài liệu Quy trình](plans/WORKFLOW-DOCUMENT-QR-CHECKLIST.md)

Trang `/documents`, Server Actions tại `src/actions/documents.ts` dùng chung phần ghi tại `src/lib/document-library-mutations.ts` với các thẻ xác nhận trong chat và route tải riêng `/media/documents/[id]` dùng nhóm bảng tài liệu trong schema `chung`. Trang `/documents/[id]` dùng ONLYOFFICE đã cấu hình cho ERP, với nguồn và callback riêng tại `/api/office/library/`. Tệp ở `var/documents/` hoặc đường dẫn bền vững cấu hình qua `DOCUMENT_STORAGE_DIR`. Sao lưu tệp cùng DB. Các giới hạn và phân quyền nằm trong [plan thư viện](plans/DOCUMENT-MANAGEMENT-CHECKLIST.md).

## Cài đặt hệ thống — 16/11/2026

Mở rộng quản trị API ngày 17/11: `src/actions/ai-governance.ts` quản lý tác vụ, ngân sách và usage; `src/lib/ai-cost.ts` tính chi phí Decimal; schema tại `src/lib/validations/ai-governance.ts`. UI `AiGovernance`, `AiGovernanceForms`, `AiUsagePanel`, `AiBudgetSummary` dùng các thành phần chung. Migration `20261117120000_quan_tri_su_dung_ai` thêm cấu hình tác vụ và sổ gọi; đã áp dụng local và kiểm chứng kỹ thuật theo [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#quản-trị-api-openai-mở-rộng--17112026). Không thêm dependency/env; chưa thay key/model hoặc ngân sách thật. Hạn mức để trống không giới hạn theo yêu cầu 17/11; quyền chat nền đã mở rộng cho DEFAULT từ 20/11 theo plan AI. Có trần cần giá đúng model, không trần vẫn ghi token khi thiếu giá; cấu hình môi trường cần được lưu thành kết nối quản lý trước khi dùng sổ chi phí.

Đã có routes `/settings`, `/settings/ai`, UI tại `src/components/settings/` và quyền `AI MANAGE_CONNECTIONS` trong RBAC hiện có; chuyển form key/model khỏi chat. Không thêm dependency hoặc biến môi trường. Thiết kế/nghiệm thu tại [plan cài đặt](plans/SYSTEM-SETTINGS-CHECKLIST.md).

[Cài đặt thông báo](plans/SYSTEM-SETTINGS-CHECKLIST.md#han-va-nhac-viec) tại `src/app/(dashboard)/settings/deadlines/` dùng `ContractDeadlineSettings.tsx` và `src/actions/contract-deadlines.ts`. Quyền `CONTRACT MANAGE_DEADLINES` cấp riêng theo công ty. `src/lib/contract-deadlines.ts` tính hạn khi xem thử và bàn giao. `src/lib/contract-deadlines-server.ts` đọc phiên bản cấu hình và tạo hạn ngay trong giao dịch mở lượt. [Ba bảng HĐ-21](THIET-KE-HAN-VA-NHAC-VIEC-HD21.md) thuộc schema `hop_dong`. [Tác vụ nhắc hạn](plans/NOTIFICATION-MANAGEMENT-CHECKLIST.md#phat-nhac) khởi động qua `src/instrumentation.ts` trên Node.js, chạy ngay và mỗi phút khi máy chủ hoạt động. Có thể dừng quét bằng `CONTRACT_REMINDERS=off` khi khởi động.

## Bản thử AI quản trị — 16/11/2026

Danh mục công cụ chat mở rộng nằm ở [ai-extension-registry.ts](../src/lib/ai-extension-registry.ts). Server nạp bộ xử lý của phân hệ khi gọi công cụ. Dashboard nạp bảng xem hoặc form xác nhận tương ứng. Đề xuất và kết quả dùng metadata của tin nhắn hiện có, các thao tác ghi dùng lại nghiệp vụ, audit và quyền của phân hệ. [Bảng chức năng](plans/AI-ASSISTANT-CHECKLIST.md#công-cụ-nghiệp-vụ-trong-chat).


Chat đăng ký các công cụ Nhân sự tại `src/actions/ai.ts`. `src/actions/ai-hr-read.ts` xử lý tra cứu, `src/actions/ai-hr-write.ts` chuẩn bị và xác nhận đề xuất. Form HR và chat dùng chung `src/lib/hr-mutations.ts` để ghi dữ liệu, cùng `src/lib/hr-overview.ts` để tính thống kê. `AiHrProposal.tsx` hiển thị bản duyệt và tải phần riêng tư của hồ sơ trực tiếp từ ERP. Hợp đồng công cụ và phạm vi kiểm chứng được ghi tại [Nhân sự trong chat](plans/AI-ASSISTANT-CHECKLIST.md#nhân-sự-trong-chat).

Danh sách/thêm/chọn mặc định tại `src/components/ai/AiConnections.tsx`, form từng kết nối dùng `AiSettings.tsx`; một công ty có nhiều key OpenAI, chat dùng mặc định. Khi thêm key đầu tiên, bảo toàn key/model môi trường vào DB/kho mã hóa nếu đang dùng; không tự sửa `.env`. Có thể gỡ `OPENAI_API_KEY` và `OPENAI_MODEL` sau khi lưu/kiểm tra kết nối quản lý, sao lưu kho + DB và restart; giữ `AI_PILOT_ACCOUNT_ID`. Không thêm dependency/env.

Đã có quản lý key/model tại `src/actions/ai-settings.ts`, `src/components/ai/AiSettings.tsx`, `src/lib/ai-connection.ts` và `src/lib/ai-secret-store.ts`. Một bảng `ket_noi_ai` giữ metadata; secret mã hóa bằng Node crypto, không thêm thư viện. Kho file mặc định `var/ai-secrets/` ngoài Git/public; `master.key` và ciphertext quyền 0600, thư mục 0700; có thể cấu hình `AI_SECRET_STORAGE_DIR` tới volume bền vững. Cần backup DB và kho ciphertext, giữ bản sao `master.key` được bảo vệ riêng; mất master key không thể giải mã khóa cũ. Nhiều instance phải dùng chung DB và volume/kho bí mật phù hợp; không đặt kho trong filesystem tạm của serverless. Không cần sửa `.env.local` để nhập API key/model qua giao diện.

Đã có bản thử theo [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#bản-thử-cho-tài-khoản-quản-trị--16112026): chat dashboard ở `src/components/ai/`, Server Action tại `src/actions/ai.ts`, hợp đồng/công cụ và cấu hình tại `src/lib/ai-pilot*.ts`. Dùng fetch tới Responses API, Zod và form tài sản/vị trí hiện có; không thêm dependency. `canUseAiChat` mở chatbot/tệp riêng cho mọi phiên hợp lệ (gồm DEFAULT); `currentAccountActor` kiểm tra tài khoản/phiên trong transaction, `currentActor` tiếp tục yêu cầu grant nghiệp vụ. `AI_PILOT_ACCOUNT_ID` chỉ còn dùng để xác định công ty của cấu hình môi trường cũ, không kiểm soát quyền chat. `OPENAI_API_KEY`/`OPENAI_MODEL` chỉ dự phòng khi chưa lưu kết nối trong DB và đúng công ty của tài khoản pilot được bind; đã có bản ghi thì trạng thái tạm dừng/lỗi kho khóa chặn gọi, không tự quay về env. Không trả khóa đã lưu về client/Git. Công việc duyệt khấu hao loại dùng `src/actions/ai-work.ts`, hợp đồng `src/lib/ai-work.ts` và thẻ `src/components/ai/AiWorkCard.tsx`; bảng `cong_viec_ai` lưu snapshot/phiên bản/trạng thái/kết quả theo tài khoản, tách khỏi lời chat. Duyệt cập nhật loại và audit trong transaction có khóa công ty; không thêm dependency hoặc biến môi trường. Lịch sử/bối cảnh chat dùng `src/actions/ai-chat.ts`, `src/lib/ai-chat.ts`, helper kiểm tra nguồn `src/lib/ai-chat-server.ts` và hai bảng `hoi_thoai_ai`/`tin_nhan_ai`. Profile có `src/components/profile/AiPreferences.tsx`, đọc/lưu tại action profile, cột `tai_khoan.huong_dan_ai_ca_nhan`; không thêm dependency/env. Chat gửi ID hội thoại và câu hỏi, máy chủ dựng lịch sử; metadata usage/giới hạn dùng nhật ký hiện có. Bảng log usage và cột hạn mức tùy chọn được bổ sung theo đợt 17/11; migration chat đã áp dụng local, kiểm thử kỹ thuật theo plan AI; nghiệm thu API thật còn lại.

## Tài sản — 12/11/2026

Tài liệu được tách ngày 18/11: [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md) giữ tiến độ/việc còn lại; [thiết kế tài sản](THIET-KE-QUAN-LY-TAI-SAN.md) giữ đặc tả DB, tự lưu, khấu hao, QR và gán vị trí.

- Tự lưu chỉnh sửa tài sản dùng hook UI `src/components/assets/use-asset-autosave.tsx` cho bảng, panel và form sửa hồ sơ/loại; giữ Server Actions trực tiếp Prisma, không thêm dependency hoặc schema. Hành vi và kiểm chứng tại [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md#tự-lưu-chỉnh-sửa-tài-sản--16112026).

- Panel sửa tại chỗ dùng `AssetDetailEditor.tsx`, chia nhóm trường với RHF/Zod và `saveAsset` sẵn có; trả hồ sơ/phiên bản mới để giữ panel/URL/cuộn, cập nhật bảng/nhóm và lịch sử. `AssetFinanceFields.tsx` dùng chung form tạo và panel, `asset-form-values.ts` ánh xạ bản nháp; `asset-depreciation.ts` tính ngày lịch/giá trị nguyên VND và `AssetDepreciationBar.tsx` hiển thị phần còn lại. Hai migration ngày 16/11 thêm 4 cột nullable tại `tai_san` và 1 cột tại `loai_tai_san`, CHECK tại DB; không thêm bảng, thư viện hoặc env. Decimal chỉ truyền qua RSC bằng chuỗi; action cũ thiếu trường mới giữ nguyên dữ liệu. Thiết kế/nghiệm thu tại [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md#sửa-trực-tiếp-trong-panel-và-thông-tin-khấu-hao--16112026).

- `AssetGroups.tsx` trình bày danh sách nhóm người/vị trí; bộ lọc loại gọn thuộc `AssetCategoryFilters.tsx`; `getAssetOverview` dùng Prisma groupBy trong transaction đọc nhất quán và quyền ASSETS. Trang `/assets` tải thống kê và mở bảng hồ sơ phân trang mặc định; lọc loại/tìm kiếm/trang được lưu trong URL. `AssetInlineEditor.tsx` sửa các ô vận hành trên một dòng qua RHF/Zod và `saveAsset` hiện có; tự lưu khi chọn/rời ô và giữ bản nháp nếu lỗi. Query vị trí chấp nhận null. Trạng thái nhóm, bộ lọc và cuộn được giữ trong `AssetManager`; form đầy đủ nhận loại mặc định và trường cần focus theo ngữ cảnh.
- Hồ sơ tài sản dùng URL `/assets?asset=<id>` và History API tích hợp Next để giữ panel/bảng khi Back/Forward. `src/lib/asset-link.ts` kiểm tra ID/đích quay lại nội bộ; middleware, trang assets/login/profile giữ link qua đăng nhập và đổi mật khẩu bắt buộc. `AssetQrCard.tsx` tải động `qrcode`, tạo PNG cục bộ, sao chép link và in một tem qua tài liệu iframe riêng. Không thêm schema, dịch vụ ngoài hoặc biến môi trường; origin lấy từ địa chỉ đang mở, có nhắc localhost. Trước in tem thực tế phải dùng địa chỉ ERP ổn định mà điện thoại truy cập được. Chi tiết và nghiệm thu tại [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md#liên-kết-hồ-sơ-và-tem-qr--16112026).

- Panel vị trí 3D dùng chung `src/components/locations/LocationAssets.tsx`, kiểu dữ liệu tại `src/lib/asset-location.ts` và kiểm tra cây tại `src/lib/location-tree.ts`. `getAssetLocationCandidates` tải tối thiểu khi mở picker (20 hồ sơ/trang); `assignAssetLocation` chỉ sửa FK vị trí trong transaction/audit ASSETS. `getHcnsRoom` đọc hồ sơ thật theo quyền riêng; hình đại diện theo loại thay minh họa từ ghi chú. Không thêm schema/dependency/env; các thay đổi từ `/assets` cũng revalidate viewer. Nghiệm thu tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md).

- Đợt giao diện thêm route `/assets`, loading và `src/components/assets/` (danh sách, form, chi tiết/lịch sử), nhãn trạng thái tại `src/lib/asset-labels.ts`. Truy vấn danh sách/phân trang và số đếm cùng bộ lọc trong transaction đọc nhất quán; lựa chọn lọc chỉ trả tên đã gắn thiết bị cho ASSETS VIEW. Menu dùng guard ASSETS; form vẫn gọi Server Actions sẵn có. Không thêm thư viện hoặc schema. Tiến độ tại plan tài sản.
- Bố cục tài sản gọn dùng Table/Tabs hiện có; `AssetCategoryIcon.tsx` ánh xạ mã loại sang icon Lucide, loại chưa biết dùng hình hộp. `SearchableSelect` nhận icon tùy chọn để dùng cùng biểu tượng trong form/bộ lọc; giá trị lựa chọn vẫn là ID. Không thêm dependency/schema/env; phạm vi và nghiệm thu tại [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md).

- Đợt 1 thêm hai model `loai_tai_san`, `tai_san`, migration `20261111095809_tai_san_muc_1`, Server Actions `src/actions/asset.ts` và validation `src/lib/validations/asset.ts`. Actions gọi Prisma trực tiếp, cùng khóa công ty/phân quyền với vị trí/HR; audit cùng transaction. Không thêm dependency hoặc biến môi trường.
- Quyền ASSETS VIEW/MANAGE tích hợp catalog, validation và ma trận `/roles`; seed chỉ thêm catalog cho cài mới, không cấp quyền mặc định. Vị trí/phòng ban bổ sung chặn xóa khi còn tài sản. Đã có route/menu `/assets` và liên kết gán vị trí ở HCNS; tiến độ và kiểm chứng tại [plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md).
- `tests/integration/assets-foundation.test.cjs` kiểm tra DB và Server Actions trên DB khôi phục riêng; chỉ giả lập cookie request/cache của Next, giữ JWT/phiên/quyền và Prisma thật. `tests/e2e/assets.spec.ts` kiểm tra giao diện/quyền và xử lý lỗi trên Chrome với DB riêng. Backup/script/đầu ra nằm ngoài Git trong `outputs/assets-foundation/` và `outputs/assets-ui/`.

## Viewer 3D thống nhất — 11/11/2026

- `src/lib/office-3d/room-detail.ts` xác định khả năng vào phòng và đọc điểm và bố trí DB; viewer/camera dùng khóa phòng chung. `RoomBackdrop.tsx` giữ nội thất nền KHĐT; `khdt-layout.ts` và `prisma/bootstrap-khdt-layout.ts` khởi tạo 12 bàn một lần, sau đó `vat_the_3d` là nguồn bố trí. Không thêm schema/dependency/env; cách nhập, giữ ID và nghiệm thu tại [plan mở rộng phòng](plans/OFFICE-3D-CHECKLIST.md#phòng-chi-tiết-dùng-chung-và-bố-trí-khđt).

- `RoomFurniture.tsx` cung cấp `EquipmentModel`/`EquipmentDisplay` dùng chung cho bàn cố định, bàn bổ sung và điểm thiết bị; nhận diện loại tại `equipmentForAssets` trong `hcns-layout.ts`. `src/lib/office-3d/equipment-layout.ts` tính vị trí từng thiết bị theo vùng bàn, dùng chung cho render và camera; memo hóa ở component, không thêm DB hoặc chạy mỗi frame. Dựng hình khối theo loại thực sự hiển thị, không tạo mesh cho thư viện chưa dùng; không thêm model/texture/dependency. Danh mục và nghiệm thu tại [plan hình tài sản](plans/OFFICE-3D-CHECKLIST.md#hình-đại-diện-các-loại-tài-sản-hiện-có).
- `OfficeChair.tsx` dùng hình học chung cho hai màu ghế. `public/office-3d/models/` chứa ảnh WebP của ba mẫu bàn và hai mẫu ghế trong bảng chỉnh sửa.

- Sửa tên/mô tả vị trí tại 3D dùng `locations/LocationEditDialog.tsx` và `LocationForm.tsx` (form được tách từ `LocationManager`, vẫn dùng chung tại `/locations`). Action `getLocationForEdit` tải một bản ghi theo quyền LOCATIONS MANAGE và công ty khi mở hộp thoại; ghi qua `saveLocation` hiện có, không thêm schema/dependency. Chi tiết tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md#sửa-thông-tin-vị-trí-ngay-trên-3d).

- `BuildingExplorer` chứa điều khiển và panel trong một vùng làm việc; hook `useExpandedWorkspace.ts` quản lý chế độ mở rộng bằng CSS trên cùng cây DOM, cô lập nền/focus/cuộn và nhường ưu tiên cho portal của hộp thoại/menu. `BuildingCanvas` giữ renderer, căn tỷ lệ camera theo kích thước vùng nhìn để resize đảo ngược được. Không thêm dependency, schema hoặc cấu hình môi trường; phạm vi và nghiệm thu ở [plan 3D](plans/OFFICE-3D-CHECKLIST.md#đề-xuất-khung-điều-khiển-và-mở-rộng).
- `architectural-layout.ts` giữ mặt bằng giản lược của ba PDF trong cấu hình tĩnh; `building-layout.ts` nối vùng đã xác nhận với khóa ánh xạ cũ. Hình đa giác dùng chung cho vùng chọn, nhãn và nền/tường thấp; camera căn theo phạm vi mới. HCNS dùng cùng tỷ lệ/trục với tầng, toàn bộ bàn/điểm quản lý đọc từ DB. Bản thử thêm bàn/điểm thiết bị dùng `vat_the_3d`, không thay tọa độ của danh mục `vi_tri`. Tên phòng chưa xác nhận để trung tính; Lễ tân dùng vị trí hiện có dưới Tầng 1 và mẫu quầy trong `vat_the_3d.mau_hien_thi`; vùng mở không dựng vách. Bộ bố trí cho chọn vị trí có sẵn, không thêm thư viện hoặc bảng mới. Phạm vi/kiểm chứng tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md#khảo-sát-mặt-bằng-kiến-trúc).
- `OfficePerson.tsx` sở hữu hình người cách điệu dùng chung hình học/vật liệu; dữ liệu từ liên kết HR–vị trí sẵn có. Chọn bàn/người trực tiếp, nhãn tên chiếu từ cùng phép biến đổi với model; `person-label-layout.ts` dàn nhãn nhân sự trong tọa độ màn hình bằng dịch đôi có giới hạn/lệch hàng, `BuildingCanvas` vẽ đường nối SVG không bắt chuột; danh sách vị trí làm đường truy cập thay thế. Không thêm bảng hoặc thư viện.
- CameraControls dùng `impl` của Drei để giới hạn bước thời gian khi vẽ trở lại sau khoảng nghỉ. Nhấp đúp phòng HCNS trong tầng giữ hướng camera và phóng tới nội thất đang nhúng; vật liệu không gian xung quanh mờ dần. Camera trở lại góc tầng đã lưu, hỗ trợ giảm chuyển động; hình người không có vòng hoạt ảnh riêng. Kiểm chứng và giới hạn tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md).

- `/office-3d` sở hữu một `BuildingCanvas`; chế độ toàn nhà/tầng/phòng và điểm chọn lưu trong URL qua History API tích hợp Next Router. `building-navigation.ts` kiểm tra tham số và chuyển tọa độ HCNS sang tọa độ tòa nhà. Viewer theo dõi URL bằng `useSyncExternalStore` để điểm chọn đổi ngay cả khi Next Router đang chờ Server Action; History API vẫn giữ Back/Forward và không tạo nguồn trạng thái thứ hai. Camera giữ góc/zoom theo cấp xem và lựa chọn; `selectionCameraKey`/`parentBuildingNavigation` dùng chung cho Esc/Back. URL có lựa chọn tài sản hoặc nhóm hình; `EquipmentDisplay` gửi sự kiện chọn/tập trung về viewer, không truy vấn DB theo mesh. Cập nhật dữ liệu không khởi tạo lại renderer.
- Bảng chi tiết dùng chung tại `building/RoomPointPanel.tsx` (thay `hcns/HcnsRoomPanel.tsx`), chỉ tải lựa chọn gán người khi mở phòng với HR MANAGE. Giữ `LocationPeople`/action gán dùng chung. `/office-3d/hcns` là đường dẫn tương thích chuyển về viewer chung; bỏ `HcnsRoomCanvas` và `HcnsRoomExplorer`, giữ model/nội thất. Không đổi DB, dependency hoặc biến môi trường. Kiểm chứng tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md).

## Tòa nhà 3D cùng phong cách HCNS — 10/11/2026

- `/office-3d` dùng `getOfficeBuilding`, `building-layout.ts`/`building-mapping.ts` và các component trong `src/components/office-3d/building/`. Viewer tải client, Fiber/Drei, camera trực giao, `frameloop="demand"`, DPR tối đa 1,5; bỏ viewer Three.js thủ công và `RoomDetailSheet` ghép người theo phòng ban.
- `HcnsRoomModel.tsx` giữ một instance nội thất trong tòa nhà; góc xoay/thu đồng tỷ lệ nằm trong cấu hình hình học. Chi tiết phòng chuyển camera trong cùng viewer, theo thiết kế ở đầu tài liệu.
- Ánh xạ nền `var/office-3d/building.json` (ngoài Git, sao lưu cùng DB) giữ tòa nhà/tầng và liên kết phòng cũ. Liên kết mới qua `RoomLinkDialog` → Server Action `office-room-link.ts` → Prisma lưu `lien_ket_phong_3d` cùng audit. `building-mapping-server.ts` hợp nhất hai nguồn và kiểm tra trùng/công ty; action đọc mô hình và lưu bố trí dùng cùng loader. Không tự tạo vị trí hoặc đoán phòng từ tên; thiếu ánh xạ tầng phải thiết lập trước. Không thêm thư viện/biến môi trường; schema và kiểm chứng tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md#quy-ước-dùng-chung-cho-các-phòng--2011).
- Cả menu/page/action tòa nhà dùng LOCATIONS; HR riêng cho người ACTIVE có FK nằm trong nhánh vị trí đã xác nhận. Không đếm nhân sự công ty như người trong tòa nhà, không truy vấn tài sản. Không đổi schema, migration, dependency, biến môi trường hoặc cấp quyền.

## Liên kết nhân sự và vị trí hai chiều — 10/11/2026

- `/locations` và bảng chi tiết HCNS trong `/office-3d` dùng chung `LocationPeople.tsx` cho tìm/gán/chuyển/bỏ gán nhân sự. Trang HCNS chỉ nạp lựa chọn nhân sự ACTIVE khi có HR MANAGE, liên kết điểm qua ID đã xác minh; người chỉ xem vẫn nhận danh sách tại điểm. `assignEmployeeLocation` cập nhật duy nhất FK vị trí, dùng cùng kiểm tra chuyển/phiên bản với form HR; mutation vẫn Prisma trực tiếp trong action. Danh sách tối thiểu cần HR VIEW, thay đổi cần HR MANAGE; không thêm schema/dependency.
- Xóa vị trí xem trước danh sách bị ảnh hưởng, kiểm tra lại phiên bản vị trí và tập người trong khóa công ty/phân quyền; tự đặt FK về null và ghi audit từng người + vị trí trong một transaction. Giữ schema/FK Restrict/trigger, không migration hoặc đổi quyền. Đợt 1 tài sản bổ sung chặn xóa/ngừng dùng vị trí còn thiết bị; xem mục nền tài sản ở đầu tài liệu.
- `tsconfig.json` loại các thư mục đầu ra/tạm khỏi kiểm tra TypeScript; bản sao app dùng kiểm thử nằm trong `outputs/`, không bị biên dịch như nguồn ứng dụng. Không thêm thư viện hoặc biến môi trường vận hành.

## Bản thử không gian HCNS — 10/11/2026

- [Plan 3D](plans/OFFICE-3D-CHECKLIST.md): `/office-3d/hcns`, đọc 10 vị trí từ DB qua `src/actions/office-room.ts`; client/viewer tại `src/components/office-3d/hcns/`, hình học và kiểm tra ánh xạ tại `src/lib/office-3d/`.
- Thêm `@react-three/fiber@9.8.2` và `@react-three/drei@10.7.9`, tương thích React 19 hiện tại; giữ Three.js hiện có. Viewer tải phía client bằng dynamic import, vẽ khi cần; không tải font/texture/model từ CDN. Không thay Next.js hoặc Prisma.
- `prisma/bootstrap-hcns-layout.ts` chuyển khảo sát cũ `prisma/data/hcns-survey.ts` và ánh xạ cục bộ `hcns.json` sang `vat_the_3d` một lần. Viewer không đọc `hcns.json` hoặc danh sách bàn cố định nữa; dùng chung `PlacedObjects`, camera và editor với KHĐT. Migration `20261117150000_bo_tri_hcns_db` lưu kích thước và khóa URL cũ, giữ ID/liên kết. Không thêm thư viện hoặc biến môi trường.
- Ghi chú nguồn ở DB/backup cục bộ, không tự phân công từ tên viết trên bản phác. Form HR đã có chọn/chuyển/gỡ vị trí chính; bản HCNS đọc người ACTIVE qua FK khi có HR VIEW/MANAGE bên cạnh LOCATIONS. Chưa tạo tài sản; khung tòa nhà đã được thay bằng cùng phong cách và dùng liên kết vị trí như mục đầu tài liệu.
- Migration `20261110160000_vi_tri_lam_viec_nhan_su` thêm FK nullable cùng công ty/Restrict, kiểm tra loại/trạng thái và bảo vệ vị trí có người tham chiếu. Đã thử backup khôi phục trước khi áp dụng local, giữ 15 bảng cũ, không seed phân công. `src/lib/work-location.ts` kiểm tra danh mục chọn; action HR có version và audit nguyên tử. Không thêm dependency/biến môi trường cho liên kết HR.
- Bố trí DB dùng `goc_xoay` (độ), chuyển sang radian tại viewer; hướng/bố trí hiện hành theo [plan 3D](plans/OFFICE-3D-CHECKLIST.md#phong-cách-hình-ảnh). Không dựng ghế theo yêu cầu.
- Bố trí bàn/điểm quản lý: `office-placement.ts` là Server Action trực tiếp Prisma, cùng khóa công ty/quyền LOCATIONS và audit với danh mục; `placement.ts` kiểm tra footprint/va chạm. `PlacementEditor` và `PlacedObjects` đặt/xoay/dịch hình trong cùng Canvas, dùng bảng `vat_the_3d`. Sao lưu DB cùng ánh xạ gốc. Migration bổ sung `20261112160000_vi_tri_bo_sung_3d`; không thêm thư viện.
- Nội thất là geometry dùng lại, không asset tải ngoài. Nhãn chọn là DOM chiếu theo camera, cùng React root với trang. `frameloop="demand"`, giới hạn DPR 1,5, shadow map 1024; kiểm thử/giới hạn đo tại plan 3D.

Thành phần tổng quan phòng 3D `RoomOverviewPanel` nhận người/tài sản đã được `office-building.ts` lọc quyền và cây vị trí hợp lệ; dùng hai tab và điều hướng tới điểm HCNS trong cùng Canvas. Không thêm thư viện, schema hoặc route; thiết kế và kiểm chứng tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md). `building/SpaceDirectory.tsx` nhóm danh sách không gian theo tầng bằng dữ liệu/ánh xạ hiện có, dùng chung cho tổng quan, đổi không gian và WebGL fallback. Trạng thái tìm của `SceneSearch` được làm trống khi chọn kết quả, chỉ remount riêng ô tìm khi đích điều hướng đổi; Canvas và bộ điều khiển camera giữ nguyên.

Tìm kiếm 3D dùng `building/SceneSearch.tsx` với `Input`/`Button` chung, gợi ý tối đa 6 đối tượng sau khi nhập và hàm thuần `lib/office-3d/scene-filter.ts`. `building/SceneLayerControls.tsx` chứa nút biểu tượng bật/tắt Nhân sự/Tài sản độc lập và menu lọc loại bằng `DropdownMenu` chung; không trộn lệnh này vào kết quả tìm kiếm. Chọn người/tài sản dùng lại lệnh camera và điều hướng, tự bật lớp cần xem. `getOfficeBuilding` đọc danh bạ tối thiểu người ACTIVE cùng công ty theo HR VIEW và danh mục loại theo ASSETS VIEW; không truy vấn khi thiếu quyền. `BuildingExplorer` giữ dữ liệu nghiệp vụ/camera riêng với bản hiển thị đã lọc; `BuildingCanvas` dùng bản lọc cho hình/nhãn, vẫn giữ hình học nền và một renderer. Không thêm API, dependency hoặc schema. Phạm vi và kiểm chứng tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md#tìm-kiếm-và-lọc-đối-tượng-trong-khung-3d).

Menu đối tượng 3D dùng wrapper `src/components/ui/context-menu.tsx` trên Radix đã cài. `BuildingCanvas` xác định phòng/điểm/người từ raycast hoặc nhãn, gửi `BuildingTarget` về `BuildingExplorer`; menu chuột phải và nút … gọi chung `spaceActions()` và các handler camera/điều hướng/editor hiện có. Không thêm tầng nghiệp vụ, API hoặc thư viện; quy ước tương tác và thứ tự thông tin được quản lý tại [plan 3D](plans/OFFICE-3D-CHECKLIST.md#quy-ước-tương-tác-và-bố-trí-thông-tin-dùng-chung).

Sửa hồ sơ từ menu 3D tải động `building/ObjectEditDialog.tsx`: tái sử dụng `LocationEditor`, `AssetDetail` và `EmployeeForm`. `getEmployeeForEdit` đọc một hồ sơ và danh mục cần thiết, yêu cầu HR MANAGE và cùng công ty; không tải tài khoản hoặc tạo mutation riêng. Lệnh sửa dùng chung với nút …, theo đúng quyền LOCATIONS/ASSETS/HR. Không đổi DB/dependency; phạm vi tại [plan sửa đối tượng](plans/OFFICE-3D-CHECKLIST.md#sửa-hồ-sơ-từ-menu-đối-tượng--16112026).

## Không gian cá nhân — triển khai 05/11/2026

[Thiết kế tài khoản và không gian cá nhân](THIET-KE-TAI-KHOAN-VA-KHONG-GIAN-CA-NHAN.md) triển khai DEFAULT, tự sinh tên đăng nhập, `/profile`, dashboard theo người đăng nhập và quản lý quyền workflow tập trung tại `/roles`. Tái sử dụng bảng hiện có; dự kiến thêm cờ đổi mật khẩu lần đầu và lưu ảnh ngoài Git. Đã thêm cờ `bat_buoc_doi_mat_khau`, `/profile`, GET `/media/avatar/[file]` (phục vụ ảnh có kiểm tra quyền) và các Server Actions cá nhân. Trình duyệt dùng Canvas thu ảnh đại diện về tối đa 512 × 512 trước khi gửi. Server Action giới hạn bản nhận ở 2 MiB và 16 triệu pixel. Máy chủ dùng `sharp@0.35.5` để kiểm tra, bỏ metadata và lưu WebP. Ảnh lưu tại `var/avatars/` ngoài Git; tùy chọn env `AVATAR_STORAGE_DIR` trỏ tới volume bền vững khi triển khai (không thay `.env` hiện tại). Sao lưu thư mục ảnh cùng DB; không đặt vào `public/`. Session đọc cờ đổi mật khẩu từ DB mỗi request; các chức năng nghiệp vụ bị chặn cho tới khi đổi xong. Đổi mật khẩu thu hồi phiên cũ và cấp lại cookie phiên hiện tại. Các mutation profile/role/account cùng khóa hàng công ty trước advisory phân quyền, thống nhất với HR/workflow. Khóa cấp username toàn hệ thống `(260127, 0)` sau khóa công ty/phân quyền; không cộng quyền giữa các tài khoản. Quyền workflow cấp tại `/roles`; màn hình workflow chỉ đọc quyền, không có action tự cấp hoặc xác nhận kích hoạt. Menu workflow chỉ hiện khi có quyền workflow. Dashboard đếm theo người/quyền và phân trang 10 dòng. Kiểm chứng: 38 E2E + 7 unit, TypeScript/lint và schema diff đạt; build Webpack đạt (còn cảnh báo bảo mật Next.js/middleware có sẵn). DB giữ nguyên 73 người, 61 tài khoản, 19 phòng và toàn bộ grant cũ; chỉ thêm DEFAULT không grant. Theo dõi tại [checklist](plans/PROFILE-DASHBOARD-CHECKLIST.md).

## Workflow thử nghiệm — 05/11/2026

- Thêm `src/actions/workflow.ts`, `src/lib/workflow-access.ts`, `src/lib/workflow-labels.ts`, validation dùng chung và `src/components/workflows/`. Route `/workflows` và `/workflows/[id]`, không REST/worker/queue/dependency/env mới.
- Trình thiết kế và màn hình hồ sơ dùng chung `WorkflowDiagramCanvas` cho ký hiệu và đường nối. `workflow-diagram-layout.ts` tính hình học từ vị trí trong sơ đồ. `WorkflowDiagramEditor` quản lý lựa chọn, thuộc tính và hoàn tác; `WorkflowCanvasMenu` dùng menu Radix hiện có cho thao tác tại nền, bước và đường nối. [Trình thiết kế sơ đồ mẫu](plans/WORKFLOW-CHECKLIST.md#trình-thiết-kế-sơ-đồ-mẫu)
- Nhánh song song 30/11: `src/lib/workflow-parallel.ts` kiểm tra nhóm tách/hợp và mô phỏng dùng chung với trình thiết kế. Engine trong `workflow.ts`, giao diện trong `WorkflowDiagramEditor/Canvas/Detail/RecordProgress`; thêm `luot_song_song`, `nhanh_song_song` và FK nullable trên bước xử lý ở schema `quy_trinh`. Không thêm dependency/env/worker. Thiết kế, migration và kết quả kiểm chứng thuộc [plan workflow](plans/WORKFLOW-CHECKLIST.md#nhánh-song-song-và-chờ-đủ-nhánh--triển-khai-30112026).
- Prisma thêm 5 bảng workflow, tổng 14 bảng; migration `20261105090000_quy_trinh_thu_nghiem` đã chạy toàn chuỗi trên DB tạm rồi áp dụng local sau backup. Không reset, không chạy seed. Backup nhất quán 9 bảng lõi trước migration lưu ngoài repo; vị trí tại `outputs/workflow/backup-path.txt`.
- Session bổ sung danh sách hành động workflow, `/roles` có nhóm checkbox riêng. Quyền quản lý không duyệt thay; người gửi/người được giao quyết định phạm vi đọc/xử lý. Không tự gán quyền hoặc trưởng phòng thực tế.
- Phát hành khóa nội dung mẫu; đổi mẫu tạo phiên bản. Hồ sơ chốt phòng người gửi, bước chốt người lúc bắt đầu, thao tác và lịch sử cùng transaction. Hộp việc bản đầu giới hạn 200 hồ sơ gần nhất; chưa có tệp/form động/nhắc việc.
- Kiểm thử: 10 E2E workflow, 20 E2E hồi quy, 6 unit đạt; TypeScript/lint và schema diff đạt. Build `npm run build -- --webpack` đạt; Turbopack gặp lỗi mở cổng tiến trình xử lý CSS (os error 1). Build còn cảnh báo có sẵn về middleware/Edge và nhắc cập nhật bảo mật Next.js; chưa nâng phiên bản. Kiểm thử tại `tests/e2e/workflow.spec.ts`; ảnh và đầu ra trong `outputs/workflow/`. Sau generate cần khởi động lại dev/Studio nếu đang mở để nạp 14 model mới.


## Quản lý vai trò — 04/11/2026

- `/roles` dùng `src/actions/role.ts` và `src/components/roles/RoleManager.tsx`: ma trận, gán/gỡ role, xem quyền hợp nhất. `src/components/ui/skeleton.tsx` dùng cho trạng thái tải trang. `role-catalog.ts` giữ danh mục chức năng hiện hành; `rbac-server.ts` chỉ chứa helper kiểm tra quyền/tính toàn vẹn dùng chung, actions vẫn gọi Prisma trực tiếp.
- Quyền HR/ACCOUNTS/ROLES/AUDIT lấy từ DB mỗi request; không suy quyền từ mã ADMIN/IT_ADMIN, chức danh hoặc head. Scope hiện hành toàn công ty; quyền scoped cũ không mở truy cập toàn công ty. Các quyền workflow cũ giữ nguyên, chưa đưa vào ma trận.
- Migration `20261104110000_quan_ly_vai_tro`: thêm bốn quyền, chuyển đặc quyền quản trị ngầm thành gán quyền DB; chuẩn hóa nhãn ADMIN/cờ vai trò chính. Partial unique index và trigger SQL kiểm tra tối đa một role chính, gán role cùng công ty, chặn chuyển công ty tài khoản/role. Không thêm bảng/cột, không đổi ID/mật khẩu; vẫn 9 bảng.
- Action role/account/HR dùng chung advisory lock theo công ty, kiểm tra lại quyền trong transaction; chống mất quản trị cuối cùng và audit cùng transaction. Sửa role/gán role dùng phiên bản cập nhật để chặn ghi đè; đổi quyền hiệu lực từ request sau. Nhật ký lọc công ty và yêu cầu AUDIT VIEW.
- `SESSION_SECRET` có sẵn bắt buộc ít nhất 32 ký tự; bỏ fallback công khai. Không đổi giá trị `.env`, không thêm dependency. Seed chỉ cấp ma trận mặc định khi khởi tạo, không phục hồi quyền bị thu hồi. Bộ khởi tạo hiện còn ADMIN/DEFAULT/HR_MANAGER; HCNS là role tùy chỉnh, seed không tạo lại role nghiệp vụ đã xóa. Cách bổ sung quyền tính năng mới theo [plan phân quyền](plans/ROLE-MANAGEMENT-CHECKLIST.md#khi-thêm-tính-năng-hoặc-quyền-mới).
- Bản sao trước migration: JSON nhất quán của 9 bảng tại thư mục backup riêng tư ngoài repo; vị trí lưu cục bộ trong `outputs/role-management/backup-path.txt`. Không đưa backup hoặc ảnh kiểm thử lên Git.


## Tổ chức kế hoạch — 04/11/2026

[docs/plans/README.md](plans/README.md) là bảng đọc nhanh; sáu checklist chỉ giữ trạng thái hiện hành, việc còn lại và tiêu chí nghiệm thu. Thiết kế bảng/cột và luồng workflow chuyển sang [THIET-KE-QUY-TRINH.md](THIET-KE-QUY-TRINH.md), vẫn là đề xuất chưa triển khai. Không thay mã ứng dụng, DB hoặc thứ tự ưu tiên trong lần rút gọn tài liệu.


## Phân công quản lý và vòng đời truy cập — 04/11/2026

- Migration `20261104082452_nguoi_phu_trach_phong` thêm cột nullable/index/FK kép `phong_ban.nguoi_phu_trach_id` → `nhan_su`; Prisma/Studio/PostgreSQL cùng tên. Vẫn 9 bảng, không seed lại hoặc tự gán trưởng phòng từ chức danh.
- `/departments` chọn người phụ trách cùng công ty; một người phụ trách nhiều phòng. `/employees` hiển thị các phòng phụ trách và hỗ trợ tạo hồ sơ kèm tài khoản tùy chọn cho người đủ quyền; khi sửa thấy các tài khoản liên kết, có thể thêm tài khoản, quản trị tài khoản cũ tại `/accounts`.
- Lưu nghỉ việc tự khóa các tài khoản đang mở, thu hồi phiên, giữ lịch sử, không tự mở lại khi tái tuyển. Server session kiểm tra cả trạng thái tài khoản và nhân sự LEFT. Mutation HR/account phối hợp advisory lock theo công ty, bảo vệ admin cuối cùng, audit và mutation nguyên tử.
- Không thêm dependency hoặc biến môi trường. Sau migrate deploy cần prisma generate và khởi động lại dev/Studio để nạp schema mới.
- Ma trận quyền theo phòng và động cơ workflow chưa triển khai; chọn head không tự cấp quyền phần mềm. Các mô tả lịch sử “sửa hồ sơ không đổi tài khoản” bên dưới được thay thế riêng với tình huống nghỉ việc/cấp tài khoản tùy chọn.


## Thống nhất tên DB với nghiệp vụ — 03/11/2026

Migration `20261103090000_thong_nhat_ten_nghiep_vu` đổi tên `nguoi_dung` → `tai_khoan`, `nguoi_dung_vai_tro` → `tai_khoan_vai_tro`; mã hồ sơ thành `nhan_su.ma_nhan_su`, trạng thái tài khoản thành `cho_phep_dang_nhap`. Tên/mã công ty, phòng ban, vai trò, quyền và FK được làm rõ theo [từ điển DB](DATABASE-DICTIONARY.md). Không thêm bảng, thư viện, biến môi trường hoặc thay quyền.

Yêu cầu tiếp theo cùng ngày đã đồng nhất **model/field Prisma với bảng/cột PostgreSQL**, ví dụ `db.nhan_su` và `nhan_su.ho_ten`. Từ 06/11/2026 áp dụng quy ước lai: bảng và trường nghiệp vụ dùng tiếng Việt không dấu; khóa/trường kỹ thuật phổ biến dùng `id`, `company_id`, `department_id`, `employee_id`, `account_id`, `role_id`, `permission_id`, `created_at`, `updated_at`; FK nghiệp vụ phức tạp dùng tiếng Việt + `_id`. Giữ map của constraint/index lịch sử. Các tên cũ trong phần lịch sử phía dưới chỉ mô tả thời điểm trước thay đổi này.

Migration `20261106113000_quy_uoc_ten_lai` thực hiện toàn bộ bằng đổi tên cột và cập nhật thân trigger, đã thử đủ chuỗi 15 migration trên DB tạm trước khi áp dụng. Sau áp dụng, Prisma diff rỗng, build Webpack và 51 E2E + 9 unit đạt; không thêm dependency hay biến môi trường.

Database local được tạo lại từ đầu ngày 06/11/2026 vì dữ liệu hiện tại chỉ dùng demo. Sau 15 migration và seed: 1 công ty, 18 phòng ban, 72 nhân sự, 1 tài khoản quản trị, 8 vai trò, 18 quyền; các bảng workflow rỗng để cấu hình mẫu demo mới. Bản JSON trước reset được lưu ngoài Git trong thư mục backup cục bộ.

Migration dùng RENAME và sửa hàm trigger bảo vệ mã trong cùng transaction; đã thử trên bản restore với fingerprint 9 bảng không đổi, sau đó áp dụng local. Cần khởi động lại dev server và Studio sau khi generate client để tránh dùng mapping cũ. Giữ nguyên 72 hồ sơ, 60 tài khoản, 19 phòng ban tại thời điểm đổi tên; không chạy lại seed/import.

## Phòng ban độc lập — 03/11/2026

ERP quản lý tên, mã, mô tả và cây cha/con qua `/departments` với HR MANAGE. Bỏ đối soát snapshot và khóa nguồn; metadata 1Office chỉ giữ lịch sử. Các action CRUD kiểm tra cùng công ty, vòng lặp cơ cấu, mã trùng và dữ liệu liên kết trước khi xóa; khóa theo công ty và ghi audit cùng transaction. Không thêm bảng, thư viện hay biến môi trường.

Đã bỏ npm script `db:sync:oneoffice-departments`; file script cũ chỉ báo ngừng sử dụng, không đọc file hay ghi DB. Seed không khôi phục cơ cấu nếu đã có phòng ban, nhân sự hoặc nhật ký phòng ban. Mọi yêu cầu nhập/đối soát 1Office cũ bên dưới là lịch sử, không là điều kiện sử dụng CRUD. Mapping vị trí 3D vẫn dựa trên mã, nên đổi mã/thêm đơn vị chưa tự tạo vị trí trên mô hình; quản lý vị trí thuộc bước riêng.

## Địa chỉ development được phép — 03/11/2026

`next.config.ts` bổ sung `allowedDevOrigins: ["127.0.2.2"]` để trang được mở tại `http://127.0.2.2:4000` có thể kết nối HMR và khởi tạo giao diện. `http://localhost:4000` vẫn được Next cho phép mặc định. Cấu hình chỉ áp dụng dev, không phải CORS/API hay quyền đăng nhập; không mở wildcard, không đổi thư viện/env. Sau khi đổi config cần dev server khởi động lại (Next dev thường tự khởi động lại). Test hồi quy: `tests/e2e/login-origin.spec.ts`.

## Đề xuất workflow sơ khai — 02/11/2026

[Thiết kế workflow](THIET-KE-QUY-TRINH.md) và [kế hoạch triển khai](plans/WORKFLOW-CHECKLIST.md) đề xuất 5 bảng cho mẫu có phiên bản, bước mẫu, hồ sơ, bước xử lý và lịch sử; tái sử dụng nhân sự/tài khoản/RBAC, bổ sung head phòng ban nếu hỗ trợ tự tìm người duyệt. Bản đầu tuần tự, một người mỗi bước, xử lý bằng Server Actions/Prisma transaction. **Chưa triển khai hoặc migration; DB vẫn 9 bảng nghiệp vụ.** Không cài dependency, đổi môi trường, thêm worker hoặc gọi 1Office trong bước thiết kế.

## Thu gọn DB, ưu tiên tài khoản và phân quyền — 31/10/2026

- Theo yêu cầu, gỡ 8 model/bảng tài sản và 8 enum bằng migration `20261031090000_remove_asset_module`; giữ nguyên các migration đã chạy. DB còn 9 bảng nghiệp vụ: Company, Department, Employee, User, Role, Permission, RolePermission, UserRole, AuditLog (ngoài `_prisma_migrations`).
- Bỏ quan hệ tài sản khỏi bảng lõi, xóa `prisma/seed-it-assets.ts` và npm script `db:seed:it-assets`. Không thêm/gỡ thư viện, không đổi biến môi trường. Script cleanup HR một lần `prisma/clean-hr-legacy.ts` đã ngừng để không truy vấn các bảng tài sản đã gỡ hoặc xóa lại dữ liệu đang dùng.
- Code 3D hiện chỉ đọc Department/Employee nên tiếp tục hoạt động. PhysicalLocation thuộc thiết kế tài sản, chưa có dữ liệu và đã gỡ cùng phân hệ.
- Tài liệu và file nguồn tài sản giữ làm lịch sử, không tự tạo lại bảng hoặc seed. Khi khởi động lại phân hệ cần kế hoạch/migration mới.
- Bốn bảng RBAC đều có vai trò riêng, giữ nguyên dữ liệu/quyền. [Kế hoạch phân quyền](plans/ROLE-MANAGEMENT-CHECKLIST.md) có sơ đồ, số liệu thực tế và các điểm chưa hoàn thiện.



## Lưu trữ tài liệu và đầu ra — 28/10/2026

Git theo dõi mã nguồn, tài nguyên ứng dụng và tài liệu Markdown. Các thư mục `outputs/`, `output/`, `ouput/`, `tmp/`, `temp/`, export 1Office và tài liệu nhị phân/ảnh trong `docs/` chỉ lưu cục bộ theo `.gitignore`. Script tạo tài liệu dùng tạm đặt trong `outputs/`. Khi clone mới, các file nguồn phục vụ seed/import và tài liệu báo cáo phải được cung cấp riêng vào đúng đường dẫn; không tự tải lại 1Office. Bỏ theo dõi giữ nguyên file trên máy, không xóa chúng khỏi lịch sử commit cũ.

## HR độc lập — triển khai 28/10/2026

- `/hr/leave` và `/api/hr/leave` dùng chung `src/lib/annual-leave.ts` và `annual-leave-server.ts`. `AnnualLeaveManager` sửa từng ô qua `src/actions/annual-leave.ts`. Xuất Excel bằng ExcelJS hiện có. [Thiết kế sổ và quyền](plans/HR-ATTENDANCE-CHECKLIST.md#db-don-nghi).

- Giới tính bổ sung ngày 09/12/2026: nhãn dùng chung tại `src/lib/employee-gender.ts`, form HR và profile đọc cùng hồ sơ; mutation HR/AI giữ một luồng lưu. Migration cộng thêm cột nullable, không thêm dependency/env; thiết kế và kiểm chứng tại [plan HR](plans/HR-CHECKLIST.md#giới-tính-nhân-sự--09122026).
- Giữ mô hình `Department → Employee → User`. PostgreSQL dùng tên Việt (`phong_ban`, `nhan_su`, `nguoi_dung`); Ở thời điểm 28/10 Studio dùng model tiếng Anh; từ 03/11 đã đồng nhất tên như phần đầu tài liệu. Không phải hai bộ bảng trùng nhau.
- Migration `20261028090000_independent_hr`: bỏ 9 cột hồ sơ legacy trong tài khoản, đổi nhãn tài khoản `ho_ten` → `ten_hien_thi`, thêm `Employee.notes` / `ghi_chu`. Mã tự cấp qua sequence/default và trigger bất biến; schema Prisma giữ `employeeCode` required có default DB. Không reset sequence.
- HR final 72 là dữ liệu khởi tạo; sau đó sửa trực tiếp trong ERP theo HR MANAGE, cùng công ty và có audit. Metadata nguồn chỉ phục vụ truy nguyên. Họ tên, chức danh, phòng ban và ghi chú không còn bị khóa vì nguồn.
- Giữ ID/mã của 72 người cùng 60 tài khoản hợp lệ/admin; loại 8 hồ sơ cũ và 8 tài khoản tương ứng sau backup. Không dựng lại toàn DB. Phòng ban, role, quyền và dữ liệu tài sản giữ nguyên.
- `prisma/bootstrap-hr-final.ts`: bootstrap final một lần cho HR rỗng, có marker/khóa theo công ty chống chạy lặp; không tạo tài khoản hàng loạt. `prisma/seed.ts` không đọc file 67 người, không ghi đè HR/phòng ban khi chạy lại. `prisma/import-hr-final-20261026.ts` đã vô hiệu hóa.
- `prisma/clean-hr-legacy.ts`: đã hoàn thành lần làm sạch 28/10, ngừng chạy từ 31/10; thuật toán cũ nằm trong backup riêng, không dùng lại cho dữ liệu vận hành.
- Form/action sử dụng validation strict, không nhận mã/metadata nguồn từ client; chọn phòng theo cây. Ghi chú vận hành chỉnh được, ghi chú file HR gốc nằm trong mục nguồn nhập. Không thêm dependency hoặc biến môi trường.
- Kiểm thử: `npx playwright test tests/e2e/hr-independent.spec.ts tests/e2e/identity.spec.ts --workers=1`. File nguồn final lưu cục bộ, cần được cấp riêng khi clone máy mới để bootstrap/kiểm thử bootstrap.

Các mục bên dưới ghi lịch sử các đợt triển khai trước; quyết định HR độc lập phía trên là hiện hành.

## Nguồn nhân sự HR chốt 26/10/2026

- `Employee.hrSourceFile`, `hrSnapshotAt`, `hrNotes` lưu nguồn HR chính thức, ngày chốt và ghi chú; không thay `externalSystem/externalId/externalSnapshotAt` của mapping 1Office.
- Migration `20261027033903_hr_final_source` chỉ thêm ba cột nullable; không xóa/đổi dữ liệu cũ.
- `prisma/hr-final-data.ts` đọc ngày Excel theo lịch UTC và mapping đã đối chiếu; `prisma/import-hr-final-20261026.ts` là lệnh nhập một lần, preview mặc định, khóa theo hash file, backup riêng tư ngoài repo, transaction và audit. Không phải API/sync định kỳ.
- Preview: `npx tsx prisma/import-hr-final-20261026.ts --company-id=1`; thêm `--apply` để nhập. Có marker ngăn nhập lại cùng snapshot, tránh đè sửa đổi mới.
- Người phụ trách chốt ưu tiên độ chính xác của file HR final 72 người (27/10/2026): tên, ngày sinh, chức danh, phòng ban gán cho người, ghi chú và danh sách người theo final. Export/API 1Office mới phải trình chênh lệch để chốt cập nhật, không tự ghi đè trường HR đã xác nhận. Không suy bộ phận con từ chức danh; giữ nguyên cây phòng ban và lưu phân bổ cũ trong audit. Không tạo tài khoản/đổi role khi nhập.
- Không thêm dependency hoặc biến môi trường; dùng `xlsx`, `tsx`, Prisma sẵn có. Kiểm thử importer: `npx tsx --test tests/unit/hr-final-data.test.ts`.


## Cập nhật nhân sự – tài khoản (26/10/2026)

- DB: `Employee` → `nhan_su` là hồ sơ người thật; `User` → `nguoi_dung` là tài khoản. `Department.employees` và `Employee.accounts` thay cho dùng tài khoản làm hồ sơ. Một người có 0..N tài khoản; role gắn từng tài khoản.
- Migration `20261026100000_split_employees_accounts`: bổ sung bảng, chuyển dữ liệu và FK tài sản; giữ ID/mật khẩu/quyền tài khoản, không xóa cột hồ sơ cũ. Các field `User.legacy*` từng giữ tạm để đối chiếu và đã được loại ở migration 28/10/2026.
- `/employees`: hồ sơ và tình trạng làm việc. `/accounts`: tạo/sửa/liên kết tài khoản, khóa/mở, đặt lại mật khẩu và gán role hiện có; chỉ ADMIN/IT_ADMIN. `/roles` vẫn chưa triển khai ma trận quản lý role.
- `src/actions/account.ts`, `src/lib/account-access.ts`, `src/lib/account-session.ts`, `src/lib/session-token.ts` (JWT cho middleware, không import Prisma), `src/components/accounts/AccountManager.tsx` là các tệp mới. `src/components/ui/checkbox.tsx` dùng Radix đã có; không thêm thư viện.
- Server xác minh tài khoản còn mở, phiên bản phiên và quyền hiện tại từ DB. Thay đổi tài khoản tăng `sessionVersion`; phiên cũ bị từ chối. Đăng nhập bằng username, không dùng mã nhân sự vì một người có nhiều tài khoản.
- Nhân sự giữ mapping 1Office; file HR final ưu tiên theo mục nguồn HR phía trên. Từ 28/10/2026 chỉ mã không sửa; tên/phòng/chức vụ sửa được theo HR MANAGE. Có thể thêm hồ sơ nội bộ chưa có mapping, cần đối chiếu trước khi đồng bộ. Chưa có importer nhân sự định kỳ/API/webhook.
- Bộ đếm: tổng hồ sơ gồm lịch sử, đang làm việc chỉ `ACTIVE`, `UNKNOWN` tách riêng. 3D chỉ hiển thị `Employee.ACTIVE`; phòng ban hiển thị tổng hồ sơ gắn đơn vị. Không đổi quy tắc vị trí ngồi 3D trong lần này.
- Giữ Next.js 16.4.0 theo yêu cầu; không thay package/dependency/env. Sau khi sinh Prisma Client cần khởi động lại dev server để tránh giữ client cũ.

## SAO ĐỎ GROUP ERP (SDG ERP)

> **Vị trí tệp:** `docs/ARCHITECTURE.md`  
> **Vai trò:** Bản thiết kế kiến trúc hệ thống cấp cao (High-Level Architecture) & Sổ bộ quản lý Dependencies/Cấu hình hạ tầng.  
> **Nguyên tắc Single Source of Truth:** Tệp này **không lặp lại** các quy chuẩn chi tiết viết mã (Coding Standards). Khi cần tra cứu chi tiết cách lập trình, tham chiếu trực tiếp đến 3 tệp quy tắc trụ cột:
> * Cơ sở dữ liệu: [.agents/rules/DATABASE-RULES.md](file:///Users/duonghoangnam/Desktop/SGDERP/.agents/rules/DATABASE-RULES.md)
> * Backend & Server Actions: [.agents/rules/BACKEND-RULES.md](file:///Users/duonghoangnam/Desktop/SGDERP/.agents/rules/BACKEND-RULES.md)
> * Frontend & UI Theme: [.agents/rules/FRONTEND-RULES.md](file:///Users/duonghoangnam/Desktop/SGDERP/.agents/rules/FRONTEND-RULES.md)

---

## 1. TỔNG QUAN HỆ THỐNG & ĐỊNH VỊ CHIẾN LƯỢC

SDG ERP là hệ thống điều hành doanh nghiệp nội bộ tập trung của **Tập đoàn Sao Đỏ**, phục vụ Trụ sở Tập đoàn và **Khối độc lập Ban QLDA KCN Nam Đình Vũ 1**.

```mermaid
graph TD
    UserClient[Người Dùng: Web / Mobile Browser] --> NextMonolith[Next.js 16 Monolith - Port 4000]
    
    subgraph Presentation & Spatial
        TailwindUI[Tailwind CSS v4 + Shadcn/UI]
        DigitalTwin3D[Three.js WebGL - 3D Building Floorplan]
    end
    
    subgraph Core Execution
        AppRouter[App Router / Server Components]
        ServerActions[Direct-to-DB Server Actions]
    end
    
    subgraph Storage & External
        PrismaORM[Prisma ORM v6.19.3]
        LocalPostgres[(PostgreSQL 5432 - Dedicated Server)]
        OneOffice[1Office - Nguồn tham khảo khởi tạo trước đây]
        AccountingServer[(Server Kế Toán Riêng - Tương Lai)]
    end

    NextMonolith --> TailwindUI
    NextMonolith --> DigitalTwin3D
    NextMonolith --> AppRouter
    AppRouter --> ServerActions
    ServerActions --> PrismaORM --> LocalPostgres
    OneOffice -.->|Lịch sử nhập ban đầu, không đồng bộ hiện hành| ServerActions
    ServerActions -.->|Tích hợp 2 chiều| AccountingServer
```

### Các Trục Nghiệp Vụ Trọng Tâm:
1. **Quản trị Nhân sự & Định danh (Core HR & IAM):** 72 người theo danh sách HR chốt 26/10/2026 (đã làm sạch hồ sơ dư), cây phòng ban 2 cấp gắn ID số nguyên (`Int`), liên kết kế thừa quyền.
2. **Không gian số 3D Tòa nhà (Digital Twin 3D Office):** Trực quan hóa mặt bằng văn phòng, định vị phòng ban và hiển thị tức thì nhân sự ngồi tại từng phòng bằng WebGL Three.js.
3. **Tài sản IT:** quản lý từng thiết bị tại `/assets`; hai bảng mới dùng chung vị trí, nhân sự, RBAC và audit. Không khôi phục schema/seed cũ đã gỡ ngày 31/10/2026.
4. **Điều hành Xe Công Vụ (Fleet Management):** Xếp lịch điều xe đưa đón giữa Tập đoàn và KCN Nam Đình Vũ.
5. **Cầu nối Phê duyệt Dự án (Executive Bridge):** Luân chuyển hồ sơ, biên bản bàn giao đất, nghiệm thu giữa Tập đoàn và Ban QLDA Nam Đình Vũ.

### Vị trí & không gian — triển khai 10/11/2026

- `/locations` nằm trong Quản trị hệ thống; `/office-3d` là menu cấp cao nhất. Cả hai chỉ hiện theo LOCATIONS VIEW/MANAGE, không thêm yêu cầu quyền admin. Thêm bảng `vi_tri`, mã tự cấp bất biến, cây cùng công ty, kiểm tra vòng lặp, trạng thái và audit. Không tự cấp quyền hoặc nhập dữ liệu mẫu.
- Cấu trúc mới: `src/actions/location.ts`, `src/lib/validations/location.ts`, `src/lib/location-tree.ts`, `src/components/locations/LocationManager.tsx`, `src/app/(dashboard)/locations/`; kiểm thử tại `tests/e2e/locations.spec.ts`.
- Migration `20261110100000_vi_tri_khong_gian` đã áp dụng sau backup/khôi phục thử DB tạm; Prisma Client đã generate. Không cài/gỡ dependency hoặc đổi biến môi trường. Khởi động lại dev/Studio sau thay schema để nạp Client mới.
- [Plan vị trí](plans/LOCATION-MANAGEMENT-CHECKLIST.md) sở hữu thiết kế và nghiệm thu; HR và tài sản dùng danh mục chọn tối thiểu; tài sản chặn xóa/ngừng dùng vị trí còn tham chiếu. Tòa nhà và HCNS đọc vị trí qua ánh xạ ID riêng theo [plan 3D](plans/OFFICE-3D-CHECKLIST.md); cách ghép phòng ban vào không gian của khung cũ đã gỡ.

### Tài sản và không gian — thiết kế lưu trữ

Phân hệ tài sản cũ đã gỡ khỏi DB ngày 31/10/2026. [Kế hoạch tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md) đã triển khai: tài sản sở hữu hai bảng `loai_tai_san`, `tai_san`. [Vị trí & không gian](plans/LOCATION-MANAGEMENT-CHECKLIST.md) là phân hệ dùng chung riêng, sở hữu `vi_tri`, menu `/locations` và quyền LOCATIONS; triển khai trước tài sản. HR đã có FK vị trí làm việc chính nullable; quyền quản lý tài sản không bao gồm sửa cây vị trí. Dùng lại RBAC và nhật ký hiện có. Vật tư tiêu hao/phụ kiện đã tách sang ba bảng và /inventory theo [plan vật tư](plans/INVENTORY-MANAGEMENT-CHECKLIST.md). Giao diện `/assets` và Server Actions đã có. Bản 3D HCNS đọc/gán người ACTIVE theo quyền HR, đọc/gán thiết bị theo quyền ASSETS qua FK vị trí riêng; khung 3D nhân sự cũ đã được thay bằng viewer tòa nhà dùng vị trí chung.

### Quy ước tên vật lý PostgreSQL — 22/10/2026

16 bảng nghiệp vụ và 194 cột được ánh xạ sang tên tiếng Việt không dấu bằng `@@map`/`@map` trong Prisma. Ví dụ `Company` → `cong_ty`, `Department` → `phong_ban`, `User` → `nguoi_dung`, `Asset` → `tai_san`; `companyId` → `company_id`. API Prisma/TypeScript giữ nguyên để các action, seed và giao diện tiếp tục hoạt động. Danh mục đầy đủ tại [DATABASE-DICTIONARY.md](./DATABASE-DICTIONARY.md); quy tắc bắt buộc tại [DATABASE-RULES.md](../.agents/rules/DATABASE-RULES.md). Migration chỉ đổi tên, không chuyển đổi dữ liệu nghiệp vụ.

### Nguồn cơ cấu và cách ánh xạ

Từ 03/11/2026, cả hồ sơ nhân sự và cơ cấu phòng ban đều do ERP quản lý độc lập sau khởi tạo. Metadata `Department.external*` giữ lịch sử nhập, không được dùng để khóa tên/cấp trên hoặc tính trạng thái khớp nguồn. Không còn giao diện đối soát hay tác vụ đồng bộ phòng ban từ 1Office. Khi sửa, khóa liên kết Employee.departmentId vẫn giữ nguyên; chỉ xóa đơn vị không còn nhân sự hoặc đơn vị con.

---

## 2. BẢN ĐỒ CẤU TRÚC THƯ MỤC DỰ ÁN

`src/components/layout/DashboardWorkspace.tsx` quản lý tab và liên kết lọc workflow giữ query, nhận nội dung workflow từ Server Component; cả hai tab được giữ mounted để bảo toàn chat/bản nháp. `AiAssistant` quản lý cột lịch sử desktop/Sheet mobile, tiêu đề, panel theo công việc và composer; `AiMessageText.tsx` định dạng đậm/code bằng text đã escape. Phạm vi tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#đề-xuất-dashboard-là-không-gian-làm-việc-với-agent--17112026); không thêm dependency, biến môi trường hoặc bảng/cột.

`src/components/ui/searchable-select.tsx` cung cấp ô chọn danh mục có tìm kiếm, dùng `popover.tsx` bọc Radix đã cài cùng Input/Button hiện có. `src/lib/search-text.ts` chuẩn hóa tiếng Việt chỉ để lọc; biểu mẫu giữ ID và kiểm tra server hiện hành. Dùng cho các danh mục tham chiếu dài tại HR, tài sản, vị trí, tài khoản và workflow; không thêm dependency, biến môi trường hoặc DB. Theo dõi tại [tổng quan plan](plans/README.md#ô-chọn-dữ-liệu-có-tìm-kiếm--12112026).

`src/components/ui/feature-overview.tsx` cung cấp thẻ số liệu, hướng dẫn mở rộng, trạng thái trống và avatar chữ cho các màn hình nghiệp vụ. Component chỉ trình bày dữ liệu đã được phân quyền từ màn hình gọi; không truy vấn DB, không cài thư viện hoặc thêm biến môi trường.

`src/components/ui/password-input.tsx` dùng Input/Button và icon Lucide hiện có để hiện/ẩn mật khẩu trong form cấp tài khoản tại Nhân sự và Tài khoản. Giữ ref và thuộc tính truy cập của React Hook Form; không lưu mật khẩu ra ngoài state của form. Chính sách cấp mới/reset và kiểm chứng tại [plan cá nhân](plans/PROFILE-DASHBOARD-CHECKLIST.md#cấp-tài-khoản-và-xem-mật-khẩu--16112026); không thêm dependency, biến môi trường hoặc schema.

Ba rule kỹ thuật Frontend/Backend/Database giữ chuẩn chung. Rule riêng tại `.agents/rules/`: [HR](../.agents/rules/HR-RULES.md), [phân quyền](../.agents/rules/ROLE-MANAGEMENT-RULES.md), [workflow](../.agents/rules/WORKFLOW-RULES.md), [tài khoản/profile/dashboard](../.agents/rules/PROFILE-DASHBOARD-RULES.md), [tài sản](../.agents/rules/ASSET-MANAGEMENT-RULES.md) và [vị trí dùng chung](../.agents/rules/LOCATION-MANAGEMENT-RULES.md). Tài sản và vị trí đã có bản đầu. Nghiệp vụ đọc tại rule riêng; thiết kế DB, trạng thái và kiểm thử theo plan liên kết. Định tuyến do `AGENTS.md` quản lý; không thêm dependency hoặc cấu hình chạy khi sắp xếp tài liệu.

Tài liệu trong `docs/strategy` dùng tên tiếng Việt không dấu, viết hoa và phân cách bằng dấu gạch ngang. File bối cảnh chính là [BOI-CANH-HIEN-TAI-VA-DINH-HUONG-SO-HOA.md](./strategy/BOI-CANH-HIEN-TAI-VA-DINH-HUONG-SO-HOA.md). Khi đổi tên phải cập nhật các liên kết trong router, checklist và tài liệu liên quan.

Ngày 20/11 bổ sung [plan Công việc và ticket hỗ trợ](plans/TASK-MANAGEMENT-CHECKLIST.md) và [rule phân hệ](../.agents/rules/TASK-MANAGEMENT-RULES.md). Bản triển khai và kho tệp theo mục Công việc bên dưới; không thêm dependency. Quy chuẩn tài liệu A/B được quản lý tại [README kế hoạch](plans/README.md#quy-chuẩn-lập-và-cập-nhật-plan).

```
SGDERP/
├── .codex/agents/                    # Agent Codex riêng của dự án, gồm erp_visual_designer
├── .agents/                          # Quy tắc & Kỹ năng dành cho AI Agent
│   └── rules/                        # 3 rule kỹ thuật chung + rule nghiệp vụ từng phân hệ
├── docs/                             # Tài liệu nghiệp vụ & Kế hoạch
│   ├── ARCHITECTURE.md               # [TỆP NÀY] Kiến trúc tổng thể & Sổ bộ thư viện
│   ├── plans/                        # Kế hoạch & Checklist phân hệ (HR-CHECKLIST.md...)
│   ├── strategy/                     # Bối cảnh hiện trạng, chiến lược số hóa và ranh giới hệ thống
│   ├── 1office-sources/               # Manifest trong Git; export nội bộ chỉ lưu cục bộ
│   └── HR_danhsachnhanvien/          # Dữ liệu nguồn Excel 67 cán bộ nhân sự
├── prisma/                           # Schema PostgreSQL, Migrations & Seed data
│   ├── schema.prisma                 # Lược đồ quan hệ thực thể (Data Model)
│   ├── migrations/                   # Lịch sử các bản migration chính thức
│   ├── seed.ts                       # Script khởi tạo 67 nhân viên, 18 phòng ban, 7 roles
│   └── sync-oneoffice-departments.ts # Nhập snapshot cơ cấu 1Office và cập nhật mapping 18 đơn vị
├── src/
│   ├── actions/                      # Server Actions xử lý logic nghiệp vụ (Direct-to-DB)
│   ├── app/                          # Next.js App Router (Giao diện & Điều hướng)
│   │   ├── (auth)/login/             # Đăng nhập
│   │   ├── (dashboard)/              # Không gian làm việc chính
│   │   │   ├── [...slug]/             # Fallback thống nhất cho URL/tính năng chưa phát triển
│   │   │   ├── departments/          # Quản lý cơ cấu phòng ban (Tree & Table)
│   │   │   ├── system/               # Tổng quan quản trị theo hợp quyền mục con, số liệu cùng công ty
│   │   │   ├── hr/                   # Tổng quan nhân sự theo quyền HR; số liệu hồ sơ cùng công ty
│   │   │   ├── employees/            # Quản lý hồ sơ & danh bạ nhân sự
│   │   │   └── office-3d/            # [3D Digital Twin] Không gian văn phòng 3D
│   │   └── globals.css               # Theme tokens & CSS toàn cục
│   ├── components/                   # Thư viện UI Components
│   │   ├── ui/                       # Atomic UI (Shadcn/UI components)
│   │   ├── layout/                   # Sidebar, Navbar, Header
│   │   │   └── FeatureInDevelopment  # Thông báo dùng chung cho chức năng chưa sẵn sàng
│   │   ├── departments/              # Giao diện Phòng ban
│   │   ├── employees/                # Giao diện Nhân sự
│   │   └── office-3d/                # Canvas 3D Three.js & Controls
│   └── lib/                          # Tiện ích dùng chung (db, auth, audit, permissions, utils)
├── tests/e2e/                        # Playwright E2E bằng Chrome hệ thống
├── .env                              # Biến môi trường local (PORT, DATABASE_URL, JWT_SECRET)
├── .env.example                      # File mẫu biến môi trường chuẩn
├── package.json                      # Danh mục dependencies và scripts chạy
├── playwright.config.ts              # Cấu hình base URL, web server, trace và Chrome channel
└── tsconfig.json                     # Cấu hình TypeScript
```

---

## 3. SỔ BỘ THƯ VIỆN & CÔNG NGHỆ (DEPENDENCY REGISTRY)
> **Quy định:** Mỗi khi chạy lệnh `npm install`, Agent **bắt buộc** bổ sung thông tin thư viện vào bảng này.

| Nhóm Phân Loại | Gói Thư Viện (Package) | Phiên Bản | Mục Đích Nghiệp Vụ & Lý Do Cài Đặt |
| :--- | :--- | :---: | :--- |
| **Framework Lõi** | `next` | `16.4.0` | Nền tảng Fullstack chính (App Router, Server Components & Actions). |
| | `react`, `react-dom` | `19.3.0` | Thư viện Render UI Core. |
| | `typescript` | `^5` | Đảm bảo tính an toàn kiểu dữ liệu tĩnh (Type-safety). |
| **Cơ Sở Dữ Liệu** | `@prisma/client`, `prisma` | `^6.19.3` | ORM kết nối PostgreSQL. *(Khóa cứng v6, không lên v7/v8).* |
| | `dotenv` | `^18.0.7` | Nạp biến môi trường cho các tiến trình chạy CLI độc lập (seed, studio). |
| **Giao Diện & Style** | `tailwindcss`, `@tailwindcss/postcss` | `^4.3.3` | Engine styling thế hệ mới theo biến CSS Variables. |
| | `radix-ui` | `^1.7.0` | Headless Accessible UI primitives cho modal, dropdown, popover. |
| | `react-day-picker` | `^9.14.0` | Lịch tiếng Việt cho trường nhập ngày dùng chung, hỗ trợ điều hướng bằng bàn phím. |
| | `lucide-react` | `^1.52.0` | Bộ biểu tượng vector giao diện chuẩn nhất quán. |
| | `sonner` | `^2.0.8` | Hệ thống Toast thông báo trạng thái thao tác người dùng. |
| | `clsx`, `tailwind-merge`, `cva` | Latest | Hợp nhất class style an toàn qua hàm helper `cn()`. |
| **Không Gian Số 3D** | `three` | `^0.186.1` | Engine WebGL dựng mô hình tòa nhà và nội thất. |
| | `@types/three` | `^0.186.0` | Type definitions cho Three.js. |
| | `@react-three/fiber` | `^9.8.2` | Quản lý scene tòa nhà và HCNS bằng React, tải client và vẽ theo yêu cầu. |
| | `@react-three/drei` | `^10.7.9` | CameraControls và hình khối bo góc dùng lại. |
| **Ảnh đại diện** | `sharp` | `^0.35.5` | Kiểm tra, giới hạn kích thước, chuẩn hóa ảnh cá nhân sang WebP trên server. |
| **Tem tài sản** | `qrcode` / `@types/qrcode` (dev) | `^1.5.4` / `^1.5.6` | Tạo PNG QR tại trình duyệt, không gửi URL hoặc hồ sơ ra dịch vụ ngoài. |
| **Đọc QR** | `jsqr` | `^1.4.0` | Kiểm tra QR bản in trên trang quét PC01 và kiểm thử QR. |
| **Nhận dạng bản quét PC01** | `tesseract.js`, `@tesseract.js-data/vie` | `^7.0.0`, `^1.0.0` | Chạy OCR tại ERP với dữ liệu tiếng Việt cài cùng ứng dụng. Đóng gói worker, lõi WASM và dữ liệu theo [hướng dẫn chạy cục bộ](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md). |
| **Bảo Mật & Xác Thực** | `jose` | `^6.2.12` | Ký & giải mã JWT Session Cookie cho kiến trúc Edge/Serverless. |
| | `bcryptjs` | `^3.0.3` | Băm mật khẩu tài khoản người dùng với Salt. |
| **Form & Xử Lý Dữ Liệu**| `zod` | `^3.25.76` | Xác thực Schema dữ liệu đầu vào phía Server Action. |
| | `react-hook-form`, `@hookform/resolvers` | `^7.89.0` | Quản lý trạng thái và validation biểu mẫu phức tạp. |
| | `@tanstack/react-table` | `^9.2.6` | Quản lý bảng dữ liệu nhân sự lớn (phân trang, lọc, sắp xếp). |
| | `xlsx` | `^0.18.5` | Đọc và nạp dữ liệu danh bạ nhân sự gốc từ file Excel. |
| **Kiểm Thử Trình Duyệt** | `@playwright/test` | `^1.64.1` | Kiểm thử E2E bằng trình duyệt thật, khảo sát DOM và xác minh giao diện desktop/mobile của SDG ERP. |

---

## 4. HẠ TẦNG & CẤU HÌNH MÔI TRƯỜNG (INFRASTRUCTURE & CONFIG)

### Các Cổng Dịch Vụ Mặc Định:
* **`4000`**: Cổng chạy ứng dụng Next.js ERP (`http://localhost:4000`).
* **`5432`**: Cổng máy chủ CSDL PostgreSQL (`localhost:5432`).
* **`5555`**: Cổng giao diện trực quan Prisma Studio (`http://localhost:5555`).

### Biến Môi Trường Chuẩn (`.env`):
```env
# Kết nối PostgreSQL (Cơ sở dữ liệu nội bộ)
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/sdg_erp?schema=public"

# Khóa bí mật ký JWT Session (tối thiểu 32 ký tự)
JWT_SECRET="sdg-erp-super-secret-key-saodogroup-2026-very-secure"

# Cổng khởi chạy hệ thống
PORT=4000
```

---

## 5. HƯỚNG DẪN KHỞI CHẠY NHANH (QUICKSTART)

Dành cho nhà phát triển mới hoặc thiết lập máy chủ triển khai:

```bash
# 1. Cài đặt các thư viện trong package.json
npm install

# 2. Cấu hình biến môi trường
cp .env.example .env

# 3. Đồng bộ cấu trúc bảng và khởi tạo HR final 72 người một lần
# Cần cung cấp riêng file HR final vào docs/HR_danhsachnhanvien/
npx prisma migrate dev
npm run db:seed

# 4. Khởi tạo cơ cấu từ snapshot cục bộ đã được cấp riêng, chỉ khi cần
# Không truy cập 1Office hoặc đồng bộ lại nhân sự
npm run db:sync:oneoffice-departments

# 5. Khởi động hệ thống
npm run dev
# Truy cập: http://localhost:4000 (Tài khoản mẫu: admin / 123456)

# 6. Chạy E2E bằng Chrome đã cài trên máy
E2E_ADMIN_USERNAME=<local-admin> E2E_ADMIN_PASSWORD=<local-password> npm run test:e2e
# Thêm E2E_ALLOW_WRITES=1 để chạy ca ghi metadata có hoàn tác.
```

Playwright 1.64 không cung cấp Chromium đóng gói cho macOS 13; cấu hình local dùng `channel: "chrome"` để chạy Google Chrome hệ thống. Video mặc định tắt để không phụ thuộc FFmpeg; trace và screenshot lỗi vẫn được giữ. Không ghi tài khoản kiểm thử vào repository.

Next.js 16 mặc định ghi tên, đối số và thời gian chạy của Server Function trong môi trường development. Vì action đăng nhập nhận mật khẩu, `next.config.ts` đặt `logging.serverFunctions: false` để tránh mật khẩu và dữ liệu form nhạy cảm xuất hiện trong terminal; request log thông thường vẫn được giữ.
Base URL E2E mặc định phải dùng `http://localhost:4000`; Next.js 16 dev HMR trên môi trường này không hydrate ổn định khi truy cập bằng `127.0.0.1`.

<a id="nhat-ky-next-dev"></a>

Với Next.js 16.4.0, `next.config.ts` đặt `experimental.turbopackFileSystemCacheForDev: false` để hạn chế [vòng lặp tải lại khi khởi động lại máy chủ với tab đang mở](https://github.com/vercel/next.js/issues/100251). Lần biên dịch đầu sau khi khởi động lại có thể chậm hơn. Fast Refresh vẫn hoạt động và [bộ nhớ đệm của bản build có cấu hình riêng](https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopackFileSystemCache). Khi nâng cấp Next.js, thử lại với tab mở qua nhiều lần khởi động trước khi bật lại bộ nhớ đệm này.

Khi chạy nền, ưu tiên nhật ký mặc định `.next/dev/logs/next-development.log`. Nếu cần ghi riêng stdout và stderr, dùng tệp tạm riêng tư ngoài thư mục dự án vì Next.js có thể dọn `.next/dev/logs` khi khởi động. Khi nghi ngờ trang tải lại liên tục, đếm yêu cầu loại Document trên Chrome và đối chiếu thời gian với sự kiện `client-hmr-latency` trong `.next/dev/trace`. Các yêu cầu nền của trang có thể lặp định kỳ mà không tải lại tài liệu.

---

## 6. QUY TRÌNH CẬP NHẬT TÀI LIỆU KHI THÊM THƯ VIỆN HOẶC ĐỔI CẤU HÌNH

Khi AI Agent hoặc kỹ sư thêm thư viện mới hoặc thay đổi hạ tầng, **thực hiện quy trình 3 bước sau**:

1. **Thực thi cài đặt:** Chạy lệnh `npm install <package>`.
2. **Cập nhật Bảng Mục 3 (Sổ bộ thư viện):** 
   - Thêm 1 dòng tương ứng gồm: Nhóm, Tên gói, Phiên bản cài đặt, và **Mục đích nghiệp vụ cụ thể** (Tại sao phải cài, phục vụ tính năng gì).
3. **Cập nhật `.env.example` & Mục 4 (nếu có biến môi trường mới):** Đảm bảo không lộ secret keys nhưng vẫn đủ thông số mẫu cho môi trường khác.

### Tài liệu báo cáo nội bộ

- `docs/bao-cao/`: bản trình bày phục vụ báo cáo thử việc và trao đổi nội bộ. `BAO-CAO-TUAN-THU-VIEC-DAU-TIEN-BAN-NHAP-01.pptx` bám 5 đầu việc tại trang 20 cẩm nang hội nhập, là bản nháp chờ người báo cáo xác nhận thông tin cá nhân và quản lý chốt KPI; không phải quyết định triển khai tính năng.
- Việc tạo báo cáo không bổ sung dependency hoặc thay đổi cấu hình ứng dụng.




### Sơ đồ tổ chức — 23/10/2026
- `src/components/departments/OrganizationChart.tsx`: client component vẽ cây ngang bằng SVG và các nút Shadcn trong foreignObject, không thêm dependency. Tọa độ/kích thước SVG tính từ cây DB; màu dùng theme Tailwind.
- Trang `/departments` có hai tab danh sách và sơ đồ dùng chung dữ liệu; tên công ty được truy vấn theo session. Đối soát snapshot chuyển vào dialog cho HR MANAGE. Sơ đồ không sửa quan hệ tổ chức.



### Cập nhật bố cục cơ cấu — 24/10/2026
- `OrganizationChart.tsx` chuyển từ cây ngang sang cây từ trên xuống, x phân theo nhánh và y phân theo cấp; đường nối SVG từ đáy nút cha tới đỉnh nút con. Không thay nguồn dữ liệu hoặc dependency.

### Kế hoạch phân quyền — 24/10/2026
- Thêm tài liệu [ROLE-MANAGEMENT-CHECKLIST.md](plans/ROLE-MANAGEMENT-CHECKLIST.md), đăng ký router AGENTS. Đây là kế hoạch, chưa thay kiến trúc chạy thật hoặc dependencies.
- Tái sử dụng Role/Permission/RolePermission/UserRole, dự kiến tách quyền RBAC, xử lý hiệu lực phiên và thêm quản lý phạm vi theo giai đoạn; xem plan cho các bước chưa thực hiện.

### Danh mục ý tưởng — 24/10/2026
- Thêm [Ý tưởng tính năng](strategy/Y-TUONG-TINH-NANG.md), ghi nhận quét mã tài sản qua web điện thoại và liên kết checklist tài sản. Chưa thay kiến trúc vận hành, schema hoặc dependency.

### Công cụ kiểm tra lần tách nhân sự (27/10/2026)

TypeScript, ESLint, Prisma validate/migrate diff và production build webpack; Playwright Chrome kiểm thử trên tài khoản tạm và dọn sau test. Prettier 3 chạy qua npm exec để định dạng tệp mới, không thêm dependency vào package.json hoặc thay lockfile. Snapshot trước chuyển đổi được lưu ngoài repo; không công khai nội dung mật khẩu băm trong báo cáo.

### Route tính năng và trang không tìm thấy — 11/11/2026

Route thật trong `src/app/(dashboard)` là nguồn xác định chức năng đã có. `[...slug]/page.tsx` chỉ giữ trang chờ cho các đường dẫn đã khai báo (công việc, cài đặt và hồ sơ nhân sự chi tiết); URL ngoài danh sách gọi `notFound()`. Đã gỡ trang tạm hoãn và bộ kiểm thử riêng của công cụ hồ sơ thanh toán AI theo yêu cầu, cùng plan và hướng dẫn khôi phục. Không có bảng hoặc dependency riêng cần gỡ; không đổi DB hay quyền dùng chung. Đối chiếu tính năng–mã nguồn–DB tại [tổng quan plan](plans/README.md#đối-chiếu-plan-với-code-và-db).

## Vật tư tiêu hao và phụ kiện — 17/11/2026

- `/inventory?kind=consumable|accessory` dùng `src/components/inventory/` (bảng/panel, form danh mục, giao dịch và breadcrumb về `/asset-management`). Server page kiểm tra phiên/quyền, tương tác qua `src/actions/inventory.ts`, Zod tại `src/lib/validations/inventory.ts`. Migration `20261207090000_vi_tri_su_dung_phu_kien` liên kết lần cấp với vị trí sử dụng tùy chọn. Phép tính tồn vẫn dựa trên nơi xuất/nhập; không thêm dependency hoặc biến môi trường.
- Prisma thêm `loai_vat_tu`, `mat_hang_vat_tu`, `giao_dich_vat_tu`; migration có hàm SQL tính tồn/đang cấp và trigger kiểm tra sổ chỉ ghi thêm. Không có bảng tồn riêng, repository/service hoặc API song song. Thiết kế, tiến độ migration và kiểm chứng tại [plan vật tư](plans/INVENTORY-MANAGEMENT-CHECKLIST.md).
- Quyền `INVENTORY VIEW/MANAGE` độc lập; catalog/ma trận dùng lại vai trò, options chỉ trả dữ liệu đủ chọn. Vị trí/phòng ban giữ FK lịch sử. Không thay gán thiết bị/người ở 3D và không thêm license.

### Vật tư IT và ticket — 18/11/2026

Migration `20261118090000_ton_chung_tieu_hao` ngày 18/11 đưa vật tư tiêu hao về tồn chung. Phụ kiện theo nơi giữ. Form tạo mặt hàng ghi số ban đầu và audit trong cùng transaction, có UUID chống lặp. Tích hợp ticket thử nghiệm cùng đợt đã thêm bảng `dong_vat_tu_quy_trinh` và FK unique trên giao dịch qua migration `20261118100000_vat_tu_ticket`. Từ 01/12, người dùng ghi tiêu hao tại phân hệ Vật tư. Các liên kết đã lưu phục vụ đối chiếu lịch sử. [Plan vật tư](plans/INVENTORY-MANAGEMENT-CHECKLIST.md)

### Điều hướng Tài sản & vật tư — 17/11/2026

`AssetOverviewSearch.tsx` tại tổng quan dùng `src/actions/asset-overview-search.ts` để tìm liên phân mục tài sản/vật tư theo quyền và công ty; giới hạn gợi ý, giữ từ khóa trên URL, mở panel hồ sơ hiện có. [Đặc tả tìm kiếm](plans/ASSET-MANAGEMENT-CHECKLIST.md#tìm-kiếm-tổng-quan-phân-hệ).

Trang tổng quan `/asset-management` đếm tài sản, vật tư và tài liệu theo quyền trong cùng snapshot RepeatableRead. Route con `[preview]/page.tsx` hiển thị hai danh sách mẫu Hợp đồng và License từ `previews.ts`, dùng cùng điều kiện truy cập tổng quan. [Plan tài sản](plans/ASSET-MANAGEMENT-CHECKLIST.md#tổng-quan-khi-mở-phân-hệ). Sidebar dùng một liên kết cho cả khu vực; `src/components/layout/ManagementBreadcrumb.tsx` thay `ManagementTabs.tsx` trên `/assets` và `/inventory`. `AssetCategoryFilters.tsx` cung cấp lựa chọn loại gọn và tìm kiếm; `asset-list-navigation.ts` đọc/ghi truy vấn danh sách vào URL bằng History API tích hợp Next. Giữ URL QR/hồ sơ hiện có, Tailwind/shadcn, không thêm dependency/env/schema. Trạng thái triển khai và kiểm chứng theo [plan IA](plans/INFORMATION-ARCHITECTURE-CHECKLIST.md).

### Đính kèm AI — 18/11/2026

`mammoth` (^1.13.0) trích DOCX thành văn bản; `yauzl` (^3.4.0) + `@types/yauzl` (^3.4.0) kiểm tra ZIP Office theo luồng có giới hạn giải nén. Tái sử dụng `xlsx` cho bảng tính trong worker `sheet-worker.cjs` (15 giây/128 MiB heap), đóng gói worker/dependency bằng outputFileTracingIncludes và `sharp` cho ảnh. Kho riêng `var/ai-attachments` (override `AI_ATTACHMENT_STORAGE_DIR`, không cần thêm `.env` local); backup cùng DB. Server Actions tải/bỏ tệp, Route Handler `/media/ai-attachments/[id]` phục vụ tải/preview có kiểm tra quyền. Bộ đọc/công cụ tại `src/lib/ai-attachment*.ts`; UI tại `AiAttachments`. Giới hạn và DB thuộc [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#đính-kèm-và-phân-tích-tệp--18112026). Upload mỗi request một tệp ≤10 MiB, Server Actions body limit 12mb (các action khác vẫn giữ validation riêng).

### Công cụ ghi tài liệu AI — 18/11/2026

Thêm `docx` (^9.15.4), `exceljs` (^4.4.0), `pdf-lib` (^1.17.1) và `@pdf-lib/fontkit` (^1.1.1) cho font Unicode cho tạo/điền Word, chỉnh bảng tính và thao tác PDF; LibreOffice được cài ở máy chạy backend để xuất PDF headless. Công cụ/worker đặt tại `src/lib/ai-document*`; kho tệp, quyền và lịch sử dùng lại phần đính kèm. Phạm vi/DB/kiểm chứng tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#tạo-sửa-và-xuất-tài-liệu--18112026).

Đợt PDF → Word 23/11 thêm `pdfjs-dist` ^6.5.438, `@napi-rs/canvas` ^1.2.0, `@xmldom/xmldom` ^0.9.12, `jszip` ^3.10.2. Node cần >=22.13.0 (máy local dùng 24). `pdf-worker.cjs` trích chữ/render trang bằng PDF.js/canvas; `word-edit-worker.cjs` sửa XML Word qua DOM/ZIP sau validation. Hai helper chạy trong worker tài liệu hiện có. Next externalize/trace thư viện, font/CMap/WASM PDF.js và binary canvas; npm ci trên đúng OS/kiến trúc máy chủ. Scan dùng ảnh trang gửi model vision ở lượt được yêu cầu, không thêm dịch vụ OCR ngoài. Không thêm env/migration; LibreOffice xuất PDF như hiện có. Giới hạn/kiểm chứng tại [plan PDF](plans/AI-ASSISTANT-CHECKLIST.md#đọc-pdf-và-dựng-word-chỉnh-sửa--23112026).

LibreOffice 26.8.3 bản Intel cho macOS 13 được cài trong `~/Applications/LibreOffice.app` từ bản phân phối ký của The Document Foundation; runtime tự tìm đường dẫn này hoặc `LIBREOFFICE_PATH`. Điền PDF Unicode dùng Noto Sans đi kèm LibreOffice, hoặc `PDF_FONT_PATH` trỏ tới font được phép dùng; Linux mặc định thử DejaVu Sans. Không thêm khóa API hoặc sửa `.env`.


Chạy môi trường mới: `npm ci`; cài LibreOffice trên **máy chạy backend**, không phải từng máy người dùng. macOS dùng bản đúng CPU tại [trang tải chính thức](https://www.libreoffice.org/download/download-libreoffice/); Linux cài gói LibreOffice Writer/Calc và font Unicode. Runtime tìm `~/Applications/LibreOffice.app`, `/Applications/LibreOffice.app`, `/usr/bin/libreoffice` hoặc `/usr/bin/soffice`; đường dẫn khác cấu hình `LIBREOFFICE_PATH` tới executable. `PDF_FONT_PATH` tùy chọn trỏ TTF Unicode cho PDF form. LibreOffice/font không nằm trong npm hoặc Git; deploy phải cung cấp riêng.

Các Server Action dùng `src/lib/shared/file-worker.ts` để Node khởi chạy trực tiếp `document-worker.cjs` và `sheet-worker.cjs`. Next đóng gói hai worker và hai tệp hỗ trợ PDF, Word trong `src/lib/shared/` cùng các thư viện cần thiết. Worker tài liệu có giới hạn heap 256 MiB và thời gian chạy 30 giây. Xuất PDF gọi executable cố định, tham số dạng mảng, profile/thư mục tạm riêng, timeout 45 giây, không truyền credential ERP. macOS chặn kết nối IP đi ra nhưng giữ IPC cần cho LibreOffice. Office có macro/đối tượng nhúng/liên kết ngoài/field code không được xử lý; sửa Excel từ chối workbook có biểu đồ/pivot/drawing để tránh mất cấu trúc. Đây không phải sandbox hệ điều hành đầy đủ: khi đưa lên Linux/production, chạy worker chuyển đổi trong container riêng, giới hạn CPU/RAM, chặn mạng và không mount dữ liệu ERP. Chưa hỗ trợ runtime edge/serverless không có process hoặc ổ đĩa ghi riêng.


Dashboard AI tinh gọn 18/11: `DashboardWorkspace` sở hữu hàng tiêu đề/tab; `AiChatActions` chứa menu hội thoại và form đổi tên dùng `renameAiChat`/`RenameChatSchema`. Tái sử dụng cột `hoi_thoai_ai.tieu_de`, không migration/dependency/env mới. Bố cục, bảo toàn ngữ cảnh và kết quả đo UX thuộc [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#tinh-gọn-theo-phản-hồi-giao-diện--18112026).

### Khung giao diện chung

`src/components/layout/AppLayout.tsx` vẫn là Server Component đọc session. `AppShell.tsx` là Client Component giữ trạng thái sidebar (mặc định thu gọn, giữ qua điều hướng nội bộ); header sticky suốt chiều ngang chứa nút menu/logo, sidebar nằm dưới header. `Sidebar` và `Header` dùng chung cấu hình nhóm điều hướng; `AppContent.tsx` là Client Component nhỏ chọn giới hạn chiều rộng theo URL và nhận nội dung server qua children. Không thêm thư viện hoặc thay quyền/route. Bản đồ menu, các mẫu vùng nội dung và kiểm chứng do [plan IA](plans/INFORMATION-ARCHITECTURE-CHECKLIST.md#khung-ứng-dụng-chung--đã-áp-dụng-1811) sở hữu.

Công cụ AI vật tư 18/11: `src/lib/ai-tool-access.ts` ánh xạ công cụ nghiệp vụ/quyền; `ai-inventory-tools.ts` chứa schema và định nghĩa công cụ; `src/actions/ai-inventory.ts` tra cứu/lập bản nháp qua action vật tư có sẵn. `InventoryItemForm` và `InventoryTransactionForm` nhận giá trị khởi tạo từ AI, giữ action lưu chung. Metadata chat thêm tham chiếu mặt hàng/loại vật tư trong JSON hiện có; không migration/dependency/env mới. Phạm vi và kiểm chứng tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#công-cụ-vật-tư-theo-quyền-tài-khoản--18112026).

Ghi nhận hàng mua qua AI: `src/actions/ai-inventory-receipt.ts` xử lý đề xuất/chỉnh sửa/duyệt nguyên tử trực tiếp Prisma; `src/lib/ai-inventory-receipt.ts` giữ hợp đồng JSON và view; `src/components/ai/AiInventoryReceiptCard.tsx` hiển thị bảng và chỉnh sửa tại chỗ. Tái sử dụng `cong_viec_ai` với loại `NHAP_VAT_TU`, dispatcher `ai-work.ts`; migration `20261119110000_cong_viec_nhap_vat_tu` chỉ mở rộng CHECK loại công việc. Không thêm dependency/env. Trạng thái áp dụng và kiểm chứng theo [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#ghi-nhận-hàng-vừa-mua--19112026).

## Công việc và ticket hỗ trợ — bản thử 20/11/2026

`src/actions/support-task.ts` truy cập Prisma trực tiếp; `src/lib/support-task*.ts` giữ validation, phạm vi quyền và lưu tệp; `src/components/tasks/` phục vụ tổng quan `/tasks/overview`, danh sách cá nhân `/tasks`, `/tasks/department`, `/tasks/[id]` và điểm tạo yêu cầu/thông báo ở dashboard. Bốn bảng nghiệp vụ, quan hệ quản lý trực tiếp trên HR và quyền `SUPPORT_TASK` theo [plan Công việc](plans/TASK-MANAGEMENT-CHECKLIST.md). Tệp ở `var/task-attachments/` ngoài Git/public, có thể dùng `TASK_ATTACHMENT_STORAGE_DIR` trỏ volume bền vững; chưa thêm biến vào `.env`. Tải từng tệp qua Server Action (giới hạn body hiện có 12 MiB), xem/tải qua `/media/task-files/[id]` kiểm tra quyền. Dùng lại Zod, sharp, pdf-lib và kiểm tra ZIP Office hiện có; không thêm dependency. Sao lưu DB cùng kho tệp; migration/restore và kiểm thử ghi tại plan.

Đợt hoàn thiện 25/11 dùng `src/lib/employee-manager-resolution.ts` chung cho HR/Công việc để xác định quản lý theo phòng hoặc chỉ định riêng và kiểm tra chu trình hiệu lực. `src/lib/task-navigation.ts` chuẩn hóa bộ lọc và trang Công việc, `src/lib/return-navigation.ts` kiểm tra đường quay lại; `TaskEditForm.tsx` dùng RHF/Zod cho chỉnh sửa có kiểm tra. Bàn giao dùng sự kiện `CHUYEN_DICH` hiện có với cờ JSON trong lịch sử. Không thêm bảng/cột/migration/dependency; quy tắc và kết quả kiểm chứng ở B.10 plan Công việc. Bố cục danh sách/chi tiết và hợp đồng phục hồi lỗi được cập nhật tại [B.11](plans/TASK-MANAGEMENT-CHECKLIST.md#b11-lỗi-báo-xong-và-giản-lược-giao-diện--25112026), tiếp tục dùng các component/action hiện có.

`TaskDraftProvider.tsx` bọc nội dung trong `AppLayout`, khóa theo công ty/tài khoản/phiên/quyền Công việc. Nháp tạo, sửa và hành động chỉ giữ trong bộ nhớ phiên giao diện; Back/chuyển trang/đóng panel rồi mở lại phục hồi giá trị cùng version/mã chống gửi trùng. Không lưu byte tệp hoặc browser storage; tải lại toàn trang có cảnh báo và chỉ nháp AI gốc trong chat được phục hồi từ DB. Nháp xóa sau gửi thành công hoặc bỏ chỉnh sửa rõ ràng.


Sao lưu công việc: chạy `node scripts/backup-support-tasks.cjs outputs/<thu-muc-moi>` với `DATABASE_URL` và `TASK_ATTACHMENT_STORAGE_DIR` của môi trường; `PG_DUMP_BIN` tùy chọn trỏ `pg_dump` tương thích phiên bản server. Script dùng snapshot PostgreSQL chung cho dump và manifest, sao chép byte bất biến, đối chiếu SHA-256; đầu ra gồm `database.dump`, `manifest.json`, `files/`. Thư mục sao lưu riêng, không ghi đè bản cũ. Phục hồi bằng `pg_restore` vào DB riêng và trỏ kho tệp tới `files/`, kiểm tra quyền và hash trước chuyển môi trường. `node scripts/check-support-task-files.cjs` chỉ đối chiếu tệp/DB và báo tệp mồ côi trên 24 giờ, không tự xóa. Đây là công cụ thủ công, chưa lập lịch/đồng bộ ra nơi lưu dự phòng. Không ghi URL/khoá vào log hoặc source.

Ticket qua AI (23/11): `src/lib/ai-support-task.ts` chứa schema/tool và hợp đồng nháp; `src/actions/ai-support-task.ts` tra danh mục tối thiểu, kiểm tra nháp bằng helper chung `validateTaskCreation`. `src/components/ai/AiSupportTicket.tsx` dùng lại `TaskCreate`, kiểm tra yêu cầu đã tạo trước mở form. Tin nhắn giữ bản nháp hoặc tham chiếu công việc trong JSON metadata. Tra cứu và chuẩn bị thao tác dùng phạm vi của phân hệ Công việc. Khung cạnh chat dùng lại `TaskDetail` để đọc dữ liệu hiện hành và xác nhận qua action nghiệp vụ. Chuông gộp theo công việc và mở hồ sơ bằng tham số `aiTask` trong tab AI. Không thêm dependency, env hoặc migration. Phạm vi/quyền và kiểm chứng theo [plan Công việc B.9](plans/TASK-MANAGEMENT-CHECKLIST.md#b9-ticket-hỗ-trợ-qua-ai-và-tinh-gọn-thao-tác--23112026).

Tra đích hỗ trợ AI: `src/lib/employee-directory-search.ts` chuẩn hóa tìm tên/mã/chức danh, tên viết tắt phòng và từ đồng nghĩa IT/CNTT; không ánh xạ người phụ trách hoặc cấp quyền. `getTaskOptions` trả danh mục tối thiểu và lý do chưa đủ điều kiện nhận; lựa chọn chat lưu trong metadata trace hiện có. Không thêm dependency/env/migration; chi tiết tại B.9 plan Công việc.

## Office web trong chat — đang triển khai 23/11/2026

ONLYOFFICE Docs chạy riêng theo `deploy/office/compose.yaml`; không cài Microsoft Office trên máy người dùng. Cấu hình `OFFICE_PUBLIC_URL` (trình duyệt), `OFFICE_INTERNAL_URL` (ERP gọi dịch vụ), `OFFICE_APP_URL` (dịch vụ gọi ERP), `OFFICE_JWT_SECRET` riêng ít nhất 32 ký tự; ví dụ tại `deploy/office/env.example`. Dùng jose có sẵn, không thêm dependency hoặc schema. `src/actions/office-editor.ts` cấp cấu hình/lệnh lưu/trạng thái; `src/lib/office-editor.ts`, `office-access.ts` kiểm tra chữ ký và quyền; `/api/office/source`, `/api/office/callback` phục vụ tích hợp không cookie, kiểm tra token và quyền hiện hành. Trạng thái nghiệm thu và DB giữ tại plan AI. Dịch vụ 10.0.0.1 đã chạy trên Mac, healthcheck trả true; kết quả chỉnh/lưu thật cập nhật tại plan AI.

Client `AiOfficePanel.tsx` nạp DocsAPI từ origin cấu hình, giữ editor khi resize và chặn mất thay đổi chưa lưu. `OFFICE_MOBILE_EDIT_ENABLED` mặc định false; Compose cho chọn `OFFICE_IMAGE`. `deploy/office/start-local.mjs` kiểm tra Docker trước, tạo `.env.office` và nối cấu hình vào `.env.local` ngoài Git, không in secret; đợi job font/cache và healthcheck tối đa 10 phút trước báo sẵn sàng. Next dev bỏ log `/api/office/` để không ghi ticket; proxy production phải bỏ query nhạy cảm. [Hướng dẫn khởi chạy](../deploy/office/README.md). Kiểm thử unit/integration và browser mô phỏng tại `tests/*/office-editor.*`; chưa thay thế Document Server thật.

Máy phát triển Mac Intel macOS 13.7.8: dùng Lima 2.3.0/VZ thay Docker Desktop mới đã hết hỗ trợ macOS 13. Đã cài binary Lima + Docker CLI 29.10.0 + Compose 5.8.0 tại `~/.local/share/sdg-office-runtime`, symlink `~/.local/bin`; plugin Compose tại `~/.docker/cli-plugins`. Tải từ release chính thức, xác minh SHA256 của Lima/Compose; không sửa shell profile hoặc cài bằng sudo. VM `sdg-office` đã khởi động 4 CPU/6 GiB RAM/50 GiB đĩa sparse, không mount thư mục cá nhân; trạng thái kiểm chứng thuộc plan AI. VM dùng Ubuntu 26.04.1 LTS, Docker Engine 29.10.0; đã thử khởi động lại và mở rộng đĩa, còn khoảng 41 GiB trống. VPS Linux dùng Docker Engine + Compose trực tiếp, không cần Lima.

Cấu hình VPS mẫu ở `deploy/office/env.vps.example`; Compose dùng chung Mac/Linux. Script local tự tìm Docker CLI và context Lima, giữ cấu hình có sẵn; `.env.office`/`.env.local` đã được tạo ngoài Git bằng khóa ngẫu nhiên riêng, mode 600. Trên Lima `OFFICE_APP_URL` dùng `host.lima.internal:4000`. Hướng dẫn VPS trong README Office gồm HTTPS/WebSocket, mạng hai chiều, DB/kho tệp/khóa và cài lại dependency theo OS; cấu hình VPS thử thực tế tại [hướng dẫn Office](../deploy/office/README.md#vps-erp-đang-chạy).

Kiểm chứng local Office thật đã đạt mở/sửa/lưu Word và Excel, công thức và xuất PDF; không gọi OpenAI. Image amd64 `onlyoffice/documentserver:10.0.0.1`, digest `sha256:ca17889f10b11141cc6441836aebdd2835cf3e1b49681b2fd6e155c94b7850b3`. Container tạo font/theme/cache rồi restart dịch vụ khi khởi động; chờ hoàn tất trước mở tài liệu. Sau reboot Mac, khởi động lại Lima rồi chạy script local; Office trong VM dùng restart policy `unless-stopped`. Chưa cấu hình tự mở VM lúc đăng nhập.

Phản hồi chat dài (23/11): migration `20261123220000_ai_long_answers` chỉ nới CHECK độ dài câu trả lời trong `tin_nhan_ai`, giữ bảng/cột và dữ liệu. Không thêm dependency/env. Giới hạn xử lý, migration và kiểm chứng tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#sửa-giới-hạn-chờ-phản-hồi-dài--23112026).

Phản hồi lỗi chat (25/11): `src/lib/ai-chat-feedback.ts` dùng chung để diễn giải lỗi và hướng xử lý; `src/components/ai/AiChatFailure.tsx` trình bày trong hội thoại. Dùng text/trạng thái tin nhắn hiện có, không thêm schema, migration, dependency hoặc env. Phạm vi và kiểm chứng tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#giải-thích-lỗi-ngay-trong-chat--25112026).

`src/lib/ai-config.ts` kết hợp giới hạn riêng của trợ lý với giới hạn tệp từ `src/lib/shared/document-limits.ts`. Backend và giao diện dùng cùng cấu hình, worker CommonJS nhận qua `workerData.limits`. Không chứa key hoặc ngân sách cá nhân. Logic nghiệp vụ vẫn ở các module hiện có; trạng thái kiểm chứng tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#cấu-hình-giới-hạn-ai-tập-trung--25112026).

Bối cảnh AI dài (25/11): dùng checkpoint tóm tắt trong JSONB tin nhắn hiện có, công cụ tra lại lịch sử trong cùng chat; không thêm thư viện/biến môi trường/bảng. Migration `20261125030000_ai_user_message_limit` chỉ nới CHECK câu hỏi lên 8.000 ký tự. Cấu hình thời gian vẫn ở `ai-config.ts`; máy chủ/proxy cần cho phép request ít nhất 660 giây. Thiết kế, giới hạn và kiểm chứng tại [plan AI](plans/AI-ASSISTANT-CHECKLIST.md#hội-thoại-dài-và-giới-hạn-nhớ).

## Namespace PostgreSQL — 17/12/2026

56 bảng được tổ chức thành 11 schema nghiệp vụ bằng Prisma v6 multi-schema. API Prisma và tên bảng giữ nguyên. `public` giữ lịch sử migration, hàm SQL/trigger và sequence mã độc lập. Các hàm và trigger riêng PC01 nằm trong schema `hop_dong`. Dùng một kết nối DB hiện có. Backup toàn DB gồm mọi schema. Mapping, SQL và kiểm chứng tại [plan namespace](plans/DATABASE-NAMESPACE-CHECKLIST.md).

## VPS thử ERP ngày 25/11/2026

Ubuntu 26.10 x86-64 chạy Docker Compose với Next.js trên Node 24 và PostgreSQL 17. PostgreSQL dùng volume riêng, các kho tệp/khóa được mount vào `/app/var`. ERP bind `127.0.0.1:4000` trên host. Nginx phục vụ `erp.saodogroup.com` và IP công cộng qua hai cấu hình HTTPS, chuyển HTTP sang HTTPS và phục vụ ACME HTTP-01 trên cổng 80. Hai chứng chỉ Let’s Encrypt riêng cho tên miền và IP dùng Certbot webroot, timer gia hạn và deploy hook reload Nginx. SSH tunnel cổng 4400 vẫn dùng được trên Mac. ONLYOFFICE Docs Community chạy trong service riêng cùng host; Nginx nhận HTTPS 8443 và chuyển WebSocket vào mạng Docker riêng giữa Office và ERP. Cấu hình và giới hạn tài nguyên tại [hướng dẫn Office](../deploy/office/README.md#vps-erp-đang-chạy). Bộ lệnh cục bộ tại `outputs/vultr-test/README.md`. Phạm vi kiểm chứng và phần còn lại tại [checklist triển khai](plans/DIGITAL-TRANSFORMATION-CHECKLIST.md#việc-cần-chốt-và-chuẩn-bị).

## VPS thử ERP ngày 11/12/2026

Máy mới dùng cùng cấu hình Docker Compose, PostgreSQL 17 và ONLYOFFICE Docs Community như đợt 25/11. DB và thư mục `var/` trên máy mới lấy từ cùng đợt đóng gói trên Mac. Mỗi VPS có volume PostgreSQL riêng. Nginx chuyển yêu cầu HTTPS qua tên miền và IP tới ERP trên loopback, đặt lại Host ở cả hai site. Tài khoản admin và các tài khoản đã cấp dùng chung trang đăng nhập HTTPS. ONLYOFFICE phục vụ trình duyệt qua HTTPS ở cổng 8443.

ERP gọi LibreOffice Writer/Calc qua `LIBREOFFICE_PATH` và một dịch vụ Gotenberg riêng. Hai container dùng mạng Docker nội bộ, gửi tài liệu qua HTTP sau kiểm tra định dạng của ERP. Dịch vụ PDF dùng 1 vCPU, tối đa 768 MiB RAM và bộ chữ Times New Roman đã có trên VPS để in biểu mẫu. Cấu hình triển khai trên Mac ở `outputs/vps-20261211/demo.override.yaml` và `convert-office`. [Cấu hình Gotenberg 8](https://gotenberg.dev/docs/8.x/configuration) · [Kiểm chứng bản trình diễn](plans/DIGITAL-TRANSFORMATION-CHECKLIST.md#việc-cần-chốt-và-chuẩn-bị)

Container `app` trực tiếp [in thông tin ký nháy](../src/lib/contract-sign-pdf.ts) và [xử lý chữ PDF](../src/lib/contract-pdf-suggestion.ts). Trong `compose.override.yaml`, gắn chỉ đọc từng tệp `times.ttf`, `timesbd.ttf`, `timesi.ttf`, `timesbi.ttf` từ `./pdf-fonts/` vào `/usr/share/fonts/truetype/msttcorefonts/` của `app` với tên lần lượt là `Times_New_Roman.ttf`, `Times_New_Roman_Bold.ttf`, `Times_New_Roman_Italic.ttf`, `Times_New_Roman_Bold_Italic.ttf`. Gotenberg đọc riêng thư mục này tại `/usr/local/share/fonts/sdg`. Khi dựng lại máy, chạy [kiểm thử PDF trình ký](../tests/unit/contract-sign-pdf.test.ts) trong môi trường của `app`.

Từ thư mục dự án trên Mac, dùng `bash outputs/vps-20261211/publish-code.sh` để chuyển commit qua SSH và áp dụng migration trên dữ liệu VPS. Khi cần thay dữ liệu thử bằng bản Mac, dùng `bash outputs/vps-20261211/sync-all.sh`. Script này gửi cả commit, PostgreSQL và `var/`, kiểm tra bản phục hồi ở DB riêng, đổi tên hai DB trong một giao dịch rồi thay kho tệp và khởi động lại app. `SESSION_SECRET` được tạo mới để các phiên cũ không gắn vào tài khoản của DB vừa chuyển. DB và kho tệp trước đó được giữ riêng trên cùng máy. Cần theo dõi dung lượng khi chuyển nhiều lần. Hướng dẫn chạy từng bước qua SSH ở `outputs/vps-20261211/README.md` trên Mac.

## VPS Ubuntu ngày 29/12/2026

Máy mới dùng Ubuntu 26.10 x86_64 với Docker Engine, Compose v2, Buildx, Nginx và Certbot. Cấu hình cục bộ tại `outputs/vps-20261229/infra/`, bản máy chủ tại `/root/sdg-test`. Giữ bộ triển khai ngày 11/12 trên Mac cho VPS cũ. Trên máy mới, tạo riêng mật khẩu PostgreSQL, khóa phiên và khóa JWT Office tại máy chủ trong `.env` và `.env.office` với quyền 600. PostgreSQL 17 có volume riêng, tài khoản ứng dụng `sdgerp` sở hữu DB `sdg_erp`. DB và kho tệp `/root/sdg-test/var` đã được chuyển cùng đợt từ Mac. Giữ cả hai khi triển khai mã ứng dụng.

Dockerfile tách bước tải thư viện Node.js 24 theo lockfile khỏi bước tạo Prisma Client và build Next.js. Trên VPS mới, `/root/sdg-test/app` là kho Git nhánh `master`. Dockerfile và `.dockerignore` được giữ riêng trên máy chủ. Thư mục `app-truoc-git` giữ bản trước khi chuyển sang Git. Khi phát hành, kiểm tra mã nguồn trong container rồi ghi commit đang chạy vào `BASE_COMMIT` và số tệp cùng mã kiểm tra vào `SOURCE_SHA256`. UFW mở TCP 22, 80, 443 và 8443. ERP chỉ lắng nghe tại `127.0.0.1:4000` trên host. Nginx phục vụ nội bộ tại `127.0.0.1:8090`, có `/healthz` để kiểm tra riêng proxy và chuyển tiếp đến cổng 4000 khi app chạy. Nginx đã nạp cấu hình HTTPS trong `nginx/` cho `erp.saodogroup.com` và IP. Cổng 80 phục vụ ACME và chuyển sang HTTPS. Certbot tự gia hạn chứng chỉ tên miền và chứng chỉ ngắn hạn của IP, kiểm tra cấu hình trước khi nạp lại Nginx. ONLYOFFICE dùng `https://66.42.49.99:8443` cho trình duyệt và `http://office` từ ERP. Callback về `http://erp-office:3000` trong mạng Docker. [Tiến độ](plans/DIGITAL-TRANSFORMATION-CHECKLIST.md#việc-cần-chốt-và-chuẩn-bị).

ONLYOFFICE 10.0.0.1 và Gotenberg 8.40.0 với LibreOffice 26.8.2.2 ở hai mạng Docker nội bộ. Chỉ ứng dụng tham gia cả hai mạng. Thư mục `pdf-fonts/` trên VPS giữ các tệp Times New Roman, Arial, Courier New và Verdana có sẵn trong bộ Office của máy này, mỗi họ có bốn kiểu. Dịch vụ PDF gắn cả thư mục ở chế độ chỉ đọc. Ứng dụng gắn riêng bốn tệp Times New Roman như trên VPS thử. Xem `outputs/vps-20261229/README.md` trên Mac để kiểm tra trước khi triển khai.
