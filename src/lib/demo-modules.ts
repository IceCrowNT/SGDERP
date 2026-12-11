import { BriefcaseBusiness, Calculator, ClipboardList, ContactRound, Factory, Receipt, HardHat, Handshake, Truck } from "lucide-react";

export const demoModules = [
  {
    slug: "kinh-doanh", title: "Kinh doanh", icon: BriefcaseBusiness,
    sections: [
      { slug: "khach-hang", title: "Khách hàng", icon: ContactRound },
      { slug: "co-hoi", title: "Cơ hội kinh doanh", icon: Handshake },
    ],
  },
  {
    slug: "ke-toan", title: "Tài chính", icon: Calculator,
    sections: [
      { slug: "ho-so", href: "/accounting/requests", title: "Hồ sơ đề nghị", icon: Receipt },
      { slug: "nha-cung-cap", href: "/accounting/suppliers", title: "Nhà cung cấp", icon: Truck },
    ],
  },
  {
    slug: "bql", title: "BQL", icon: HardHat,
    sections: [
      { slug: "du-an", title: "Thông tin dự án", icon: Factory },
      { slug: "nhat-ky", title: "Nhật ký hiện trường", icon: ClipboardList },
    ],
  },
] as const;
