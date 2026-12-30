"use client";
import { prepareImageUpload } from "@/lib/prepare-image-upload";
import { employeeGenderLabel } from "@/lib/employee-gender";
import { AiPreferences } from "@/components/profile/AiPreferences";
import { useState, useTransition } from "react";
import { UserRound, Building2, BriefcaseBusiness, BadgeCheck, ContactRound, LockKeyhole } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  getMyProfile,
  saveMyProfile,
  changeMyPassword,
  saveMyAvatar,
} from "@/actions/profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
type Profile = NonNullable<Awaited<ReturnType<typeof getMyProfile>>>;
export function ProfileManager({ data, returnTo }: { data: Profile; returnTo?: string | null }) {
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>(
    {},
  );
  const [tab, setTab] = useState<"personal" | "password">(
    data.mustChangePassword ? "password" : "personal",
  );
  const router = useRouter();
  const p = data.person;
  const initials = data.name
    .split(" ")
    .slice(-2)
    .map((n) => n[0])
    .join("");
  const date = (v: Date | null) =>
    v
      ? new Date(v).toLocaleDateString("vi-VN", { timeZone: "UTC" })
      : "Chưa cập nhật";
  const readOnly = p
    ? {
        "Họ và tên": p.ho_ten,
        "Mã nhân sự": p.ma_nhan_su,
        "Phòng ban": p.phong_ban?.ten_phong_ban,
        "Chức vụ": p.chuc_vu,
        "Giới tính": employeeGenderLabel(p.gioi_tinh),
        "Ngày sinh": date(p.ngay_sinh),
        "Ngày vào làm": date(p.ngay_vao_lam),
        "Tình trạng":
          p.tinh_trang_lam_viec === "ACTIVE"
            ? "Đang làm việc"
            : "Chưa xác nhận",
        "Phòng phụ trách": p.danh_sach_phong_phu_trach
          .map((d) => d.ten_phong_ban)
          .join(", "),
      }
    : {};
  function handleResult(r: {
    success: boolean;
    message: string;
    fieldErrors?: Record<string, string[] | undefined>;
  }) {
    if (!r.success) {
      setErrors(r.fieldErrors ?? {});
      toast.error(r.message);
      return;
    }
    setErrors({});
    toast.success(r.message);
    router.refresh();
  }
  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><UserRound className="size-6 text-primary" aria-hidden="true" />Hồ sơ của tôi</h1>
      {data.mustChangePassword && (
        <p
          role="alert"
          className="rounded-xl border border-primary/30 bg-primary/5 p-4"
        >
          Bạn đang dùng mật khẩu tạm. Hãy đổi mật khẩu trước khi sử dụng hệ
          thống.
        </p>
      )}
      <section className="flex flex-wrap items-center gap-5 rounded-2xl border bg-card p-5">
        <Avatar className="h-20 w-20">
          <AvatarImage src={data.avatar ?? undefined} alt={data.name} />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold break-words">{data.name}</h2>
          <p className="mt-2 flex items-start gap-2 text-muted-foreground"><BriefcaseBusiness className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {p?.chuc_vu || "Tài khoản nội bộ"}
          </p>
          {p?.phong_ban && <p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground"><Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{p.phong_ban.ten_phong_ban}</p>}
          <div className="mt-3 flex flex-wrap gap-2"><Badge variant="secondary">@{data.username}</Badge>{p && <Badge variant="outline">{p.ma_nhan_su}</Badge>}</div>
        </div>
        {p && !data.mustChangePassword && (
          <form
            className="w-full space-y-2 sm:w-auto"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const payload = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
              start(async () => {
                if (payload.get("command") === "remove") {
                  payload.delete("file");
                } else {
                  const file = payload.get("file");
                  if (!(file instanceof File) || !file.size) {
                    toast.error("Hãy chọn ảnh đại diện.");
                    return;
                  }
                  try {
                    payload.set("file", await prepareImageUpload(file, 512, "square"), "avatar.png");
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Không thể thu nhỏ ảnh.");
                    return;
                  }
                }
                try {
                  const result = await saveMyAvatar(payload);
                  handleResult(result);
                  if (result.success) form.reset();
                } catch {
                  toast.error("Gửi ảnh thất bại. Vui lòng thử lại.");
                }
              });
            }}
          >
            <label htmlFor="avatar-file" className="text-sm">
              Ảnh đại diện
            </label>
            <Input
              id="avatar-file"
              name="file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={pending}
              aria-describedby="avatar-hint"
            />
            <p id="avatar-hint" className="text-xs text-muted-foreground">Ảnh JPEG, PNG hoặc WebP sẽ được tự động thu nhỏ.</p>
            <div className="flex gap-2">
              <Button
                name="command"
                value="upload"
                disabled={pending}
                variant="outline"
              >
                {pending ? "Đang lưu…" : "Thay ảnh"}
              </Button>
              {data.avatar && (
                <Button
                  name="command"
                  value="remove"
                  disabled={pending}
                  variant="ghost"
                >
                  Xóa ảnh
                </Button>
              )}
            </div>
          </form>
        )}
      </section>
      <div
        role="tablist"
        aria-label="Hồ sơ cá nhân"
        className="flex flex-wrap gap-2"
      >
        <Button
          role="tab"
          aria-selected={tab === "personal"}
          variant={tab === "personal" ? "default" : "outline"}
          disabled={data.mustChangePassword}
          onClick={() => {
            setTab("personal");
            setErrors({});
          }}
        >
          <ContactRound className="size-4" aria-hidden="true" />Thông tin cá nhân
        </Button>
        <Button
          role="tab"
          aria-selected={tab === "password"}
          variant={tab === "password" ? "default" : "outline"}
          onClick={() => {
            setTab("password");
            setErrors({});
          }}
        >
          <LockKeyhole className="size-4" aria-hidden="true" />Tài khoản và mật khẩu
        </Button>
      </div>
      {tab === "personal" && !data.mustChangePassword ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold"><BadgeCheck className="size-5 text-primary" aria-hidden="true" />Thông tin nhân sự</h2>
            {p ? (
              <dl className="grid gap-4 sm:grid-cols-2">
                {Object.entries(readOnly).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-muted/30 p-3">
                    <dt className="text-sm text-muted-foreground">{k}</dt>
                    <dd className="break-words">{v || "Chưa cập nhật"}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>
                Tài khoản hệ thống chưa liên kết hồ sơ nhân sự. Bạn vẫn có thể
                đổi mật khẩu.
              </p>
            )}
          </section>
          {p && (
            <form
              className="space-y-4 rounded-xl border bg-card p-5"
              action={(f) =>
                start(async () => {
                  handleResult(
                    await saveMyProfile({
                      phone: String(f.get("phone") ?? ""),
                      email: String(f.get("email") ?? ""),
                      address: String(f.get("address") ?? ""),
                    }),
                  );
                })
              }
            >
              <h2 className="flex items-center gap-2 font-semibold"><ContactRound className="size-5 text-primary" aria-hidden="true" />Thông tin liên hệ</h2>
              {(
                [
                  { key: "phone", label: "Điện thoại", value: p.so_dien_thoai },
                  { key: "email", label: "Email", value: p.thu_dien_tu },
                  { key: "address", label: "Địa chỉ", value: p.dia_chi },
                ] as const
              ).map((f) => (
                <div key={f.key} className="space-y-2">
                  <label htmlFor={f.key}>{f.label}</label>
                  <Input
                    id={f.key}
                    name={f.key}
                    defaultValue={f.value ?? ""}
                    disabled={pending}
                    aria-invalid={Boolean(errors[f.key])}
                    aria-describedby={`${f.key}-error`}
                  />
                  <p id={`${f.key}-error`} className="text-sm text-destructive">
                    {errors[f.key]?.[0]}
                  </p>
                </div>
              ))}
              <Button tone="info" disabled={pending}>
                {pending ? "Đang lưu…" : "Lưu thông tin cá nhân"}
              </Button>
            </form>
          )}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border bg-card p-5 space-y-3">
            <h2 className="font-semibold">Tài khoản đăng nhập</h2>
            <p className="break-all">{data.username}</p>
            <p>Vai trò: {data.roles.join(", ") || "Quyền cá nhân cơ bản"}</p>
            <p className="text-sm text-muted-foreground">
              Đổi mật khẩu chỉ áp dụng cho tài khoản này và sẽ thu hồi các phiên
              đăng nhập cũ.
            </p>
          </section>
          <form
            className="rounded-xl border bg-card p-5 space-y-4"
            action={(f) =>
              start(async () => {
                const r = await changeMyPassword({
                  currentPassword: f.get("currentPassword"),
                  newPassword: f.get("newPassword"),
                  confirmation: f.get("confirmation"),
                });
                handleResult(r);
                if (r.success) { router.replace(returnTo ?? "/profile"); router.refresh(); }
              })
            }
          >
            <h2 className="font-semibold">Đổi mật khẩu</h2>
            <p className="text-sm text-muted-foreground">
              <span className="text-destructive">*</span> Trường bắt buộc
            </p>
            {[
              { key: "currentPassword", label: "Mật khẩu hiện tại" },
              { key: "newPassword", label: "Mật khẩu mới" },
              { key: "confirmation", label: "Nhập lại mật khẩu mới" },
            ].map((f) => (
              <div key={f.key} className="space-y-2">
                <label htmlFor={f.key}>
                  {f.label} <span className="text-destructive">*</span>
                </label>
                <Input
                  aria-label={f.label}
                  id={f.key}
                  name={f.key}
                  type="password"
                  autoComplete={
                    f.key === "currentPassword"
                      ? "current-password"
                      : "new-password"
                  }
                  aria-required
                  required
                  disabled={pending}
                  aria-invalid={Boolean(errors[f.key])}
                  aria-describedby={`${f.key}-error`}
                />
                <p id={`${f.key}-error`} className="text-sm text-destructive">
                  {errors[f.key]?.[0]}
                </p>
              </div>
            ))}
            <Button tone="info" disabled={pending}>
              {pending ? "Đang lưu…" : "Đổi mật khẩu"}
            </Button>
          </form>
        </div>
      )}
      {!data.mustChangePassword && data.aiPreferences && <AiPreferences initial={data.aiPreferences} />}
    </div>
  );
}
