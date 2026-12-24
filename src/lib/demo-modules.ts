import { BriefcaseBusiness, Calculator, ClipboardList, ContactRound, Factory, Receipt, HardHat, Handshake, Truck } from "lucide-react";

export const accountingRequests = { slug: "ho-so", href: "/accounting/requests", title: "Hồ sơ đề nghị", icon: Receipt } as const;

export const demoModules = [
  {
    slug: "kinh-doanh", title: "Khách hàng", showInMenu: false, icon: BriefcaseBusiness,
    sections: [
      { slug: "khach-hang", title: "Danh sách khách hàng", icon: ContactRound },
      { slug: "co-hoi", title: "Cơ hội kinh doanh", icon: Handshake },
    ],
  },
  {
    slug: "ke-toan", title: "Tài chính", showInMenu: true, icon: Calculator,
    sections: [
      accountingRequests,
      { slug: "nha-cung-cap", href: "/accounting/suppliers", title: "Nhà cung cấp", icon: Truck },
    ],
  },
  {
    slug: "bql", title: "Dự án", showInMenu: false, icon: HardHat,
    sections: [
      { slug: "du-an", title: "Thông tin dự án", icon: Factory },
      { slug: "nhat-ky", title: "Nhật ký hiện trường", icon: ClipboardList },
    ],
  },
] as const;
