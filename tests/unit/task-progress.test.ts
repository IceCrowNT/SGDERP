import assert from "node:assert/strict";
import { test } from "node:test";
import {
  taskProgressOwner,
  taskProgressSteps,
} from "../../src/components/tasks/TaskProgress";

type Task = Parameters<typeof taskProgressSteps>[0];
const received = new Date("2026-11-25T03:00:00Z");
const reported = new Date("2026-11-25T04:00:00Z");
const accepted = new Date("2026-11-25T07:00:00Z");
const direct: Task = {
  loai_dich_nhan: "CA_NHAN",
  che_do_nghiem_thu: "KHONG_CAN",
  trang_thai: "CHO_NHAN",
  nhan_luc: null,
  bao_xong_luc: null,
  nghiem_thu_luc: null,
};

function inspect(changes: Partial<Task>, assignedByDepartment = false) {
  const steps = taskProgressSteps(
    { ...direct, ...changes },
    assignedByDepartment,
  );
  const current = steps.filter((step) => step.state === "current");
  assert.equal(current.length, 1);
  return { current: current[0].label, labels: steps.map((step) => step.label) };
}

test("the department queue precedes assignment and a new assignee must receive the task", () => {
  assert.equal(
    inspect({ loai_dich_nhan: "PHONG_BAN" }).current,
    "Chờ phân công",
  );
  assert.equal(inspect({}).labels.includes("Đã phân công"), false);
  const reassigned = inspect({}, true);
  assert.equal(reassigned.current, "Chờ nhận");
  assert.ok(reassigned.labels.includes("Đã phân công"));
  assert.ok(!reassigned.labels.includes("Đã nhận"));
});

test("supplement goes back to the worker and only an effective report advances to acceptance", () => {
  const task = {
    nhan_luc: received,
    che_do_nghiem_thu: "NGUOI_YEU_CAU",
  } as const;
  assert.equal(
    inspect({ ...task, trang_thai: "DANG_THUC_HIEN" }).current,
    "Đang thực hiện",
  );
  const supplement = inspect({ ...task, trang_thai: "CAN_BO_SUNG" });
  assert.equal(supplement.current, "Cần bổ sung");
  assert.ok(!supplement.labels.includes("Đã báo xong"));
  const review = inspect({
    ...task,
    trang_thai: "CHO_NGHIEM_THU",
    bao_xong_luc: reported,
  });
  assert.equal(review.current, "Chờ nghiệm thu");
  assert.ok(review.labels.includes("Đã báo xong"));
});

test("completion records review only if it actually happened", () => {
  const task = {
    trang_thai: "HOAN_THANH",
    nhan_luc: received,
    bao_xong_luc: reported,
  } as const;
  assert.deepEqual(inspect(task).labels, [
    "Đã gửi",
    "Đã nhận",
    "Đã báo xong",
    "Hoàn thành",
  ]);
  assert.ok(
    inspect({
      ...task,
      che_do_nghiem_thu: "QUAN_LY",
      nghiem_thu_luc: accepted,
    }).labels.includes("Đã nghiệm thu"),
  );
});

test("refusal and cancellation finish at their real outcome, including a cancelled pending review", () => {
  assert.deepEqual(inspect({ trang_thai: "TU_CHOI" }).labels, [
    "Đã gửi",
    "Từ chối",
  ]);
  assert.deepEqual(
    inspect({
      trang_thai: "DA_HUY",
      nhan_luc: received,
      bao_xong_luc: reported,
      che_do_nghiem_thu: "QUAN_LY",
    }).labels,
    ["Đã gửi", "Đã nhận", "Đã báo xong", "Đã hủy"],
  );
});

test("the highlighted step names its actual participant for each handoff", () => {
  const task = {
    ...direct,
    phong_ho_tro: { ten_phong_ban: "HCNS" },
    nguoi_duoc_yeu_cau: { ho_ten: "Người được giao" },
    nguoi_thuc_hien: { ho_ten: "Người đang làm" },
    nguoi_nghiem_thu: { ho_ten: "Người duyệt" },
  };
  const department = { ...task, loai_dich_nhan: "PHONG_BAN" as const };
  assert.deepEqual(taskProgressOwner(department, "Trưởng phòng"), {
    role: "Người phân công",
    name: "Trưởng phòng",
  });
  assert.deepEqual(taskProgressOwner(department, null), {
    role: "Phòng phân công",
    name: "HCNS",
  });
  assert.equal(taskProgressOwner(task, null)?.name, "Người được giao");
  for (const status of ["DANG_THUC_HIEN", "CAN_BO_SUNG"] as const) {
    assert.equal(
      taskProgressOwner({ ...task, trang_thai: status }, null)?.name,
      "Người đang làm",
    );
  }
  assert.equal(
    taskProgressOwner({ ...task, trang_thai: "CHO_NGHIEM_THU" }, null)?.name,
    "Người duyệt",
  );
  for (const status of ["HOAN_THANH", "DA_HUY", "TU_CHOI"] as const) {
    assert.equal(
      taskProgressOwner({ ...task, trang_thai: status }, null),
      null,
    );
  }
});
