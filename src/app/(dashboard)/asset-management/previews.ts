import { FilePenLine, KeyRound } from "lucide-react";

export const assetPreviews = [
  {
    slug: "contracts",
    name: "Hợp đồng",
    icon: FilePenLine,
    unit: "hợp đồng mẫu",
    columns: ["Tên hợp đồng", "Số hợp đồng", "Đơn vị phụ trách", "Thời hạn"],
    rows: [
      ["Bảo trì hệ thống mạng", "HĐ-001", "IT", "01/01/2026 – 31/12/2026"],
      ["Thuê máy photocopy", "HĐ-002", "Hành chính", "01/07/2026 – 30/06/2027"],
      ["Cung cấp văn phòng phẩm", "HĐ-003", "Hành chính", "01/10/2026 – 30/09/2027"],
    ],
  },
  {
    slug: "licenses",
    name: "License",
    icon: KeyRound,
    unit: "bản quyền mẫu",
    columns: ["Phần mềm", "Phạm vi cấp", "Đã cấp / Tổng số", "Hạn sử dụng"],
    rows: [
      ["Microsoft 365 Business Standard", "Theo người dùng", "3 / 5 người", "31/12/2026"],
      ["Windows 11 Pro", "Theo thiết bị", "8 / 10 máy", "Vĩnh viễn"],
      ["Phần mềm báo cáo nội bộ", "Theo phòng ban", "1 / 1 phòng", "30/06/2027"],
    ],
  },
];
