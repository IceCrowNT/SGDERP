import type { demoModules } from "@/lib/demo-modules";

type Section = (typeof demoModules)[number]["sections"][number]["slug"];
type SampleRow = [string, string, string];
type SampleList = {
  description: string;
  columns: [string, string, string];
  rows: SampleRow[];
  highlights?: { label: string; status: string }[];
};

// Giữ số dòng của bảng gốc để kết quả tìm kiếm vẫn trỏ đúng hồ sơ khi đang lọc.
export function sampleRows(list: SampleList, status?: string) {
  return list.rows.map((values, index) => ({ values, number: index + 1 }))
    .filter(row => status === undefined || row.values[2] === status);
}

export const samples: Record<Section, SampleList> = {
  "khach-hang": {
    description: "Đầu mối và nhu cầu thuê của từng doanh nghiệp.",
    columns: ["Khách hàng", "Lĩnh vực", "Nhu cầu"],
    rows: [
      ["Doanh nghiệp Minh Hải", "Logistics", "Thuê kho"],
      ["Doanh nghiệp An Phú", "Sản xuất", "Thuê đất công nghiệp"],
    ],
  },
  "co-hoi": {
    description: "Theo dõi cơ hội từ lần trao đổi đầu đến khảo sát và báo giá.",
    columns: ["Cơ hội", "Khách hàng", "Giai đoạn"],
    highlights: [
      { label: "Cơ hội hẹn khảo sát", status: "Hẹn khảo sát" },
      { label: "Cơ hội cần báo giá", status: "Chuẩn bị báo giá" },
    ],
    rows: [
      ["Thuê kho 2.000 m²", "Doanh nghiệp Minh Hải", "Hẹn khảo sát"],
      ["Thuê đất xây xưởng", "Doanh nghiệp An Phú", "Chuẩn bị báo giá"],
    ],
  },
  "ho-so": {
    description: "Lập đề nghị thanh toán, gửi chứng từ và theo dõi hồ sơ của bạn.",
    columns: ["Nội dung đề nghị", "Loại hồ sơ", "Tình trạng"],
    rows: [],
  },
  "nha-cung-cap": {
    description: "Danh bạ đơn vị cung cấp hàng hóa, dịch vụ.",
    columns: ["Nhà cung cấp", "Hàng hóa / dịch vụ", "Đầu mối"],
    rows: [
      ["Kỹ thuật Bình Minh", "Bảo dưỡng thiết bị", "Bộ phận dịch vụ"],
      ["Văn phòng phẩm An Bình", "Vật tư văn phòng", "Bộ phận bán hàng"],
    ],
  },
  "du-an": {
    description: "Các dự án tại KCN Nam Đình Vũ và giai đoạn thực hiện.",
    columns: ["Dự án", "Khu vực", "Giai đoạn"],
    highlights: [
      { label: "Dự án đang thi công", status: "Thi công" },
    ],
    rows: [
      ["Cải tạo tuyến thoát nước", "Tuyến đường A", "Khảo sát"],
      ["Bổ sung chiếu sáng", "Trục đường B", "Thi công"],
    ],
  },
  "nhat-ky": {
    description: "Ghi nhận theo vị trí và theo dõi việc xử lý tại hiện trường.",
    columns: ["Ghi nhận", "Vị trí", "Tình trạng"],
    highlights: [
      { label: "Ghi nhận hiện trường đang kiểm tra", status: "Đang kiểm tra" },
    ],
    rows: [
      ["Đọng nước sau mưa", "Tuyến đường A", "Đang kiểm tra"],
      ["Thay đèn chiếu sáng", "Trục đường B", "Đã nghiệm thu"],
    ],
  },
};
