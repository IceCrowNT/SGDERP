BEGIN;

-- Re-open the existing approval visit. No decision is taken and parallel branches stay in place.
DO $$
DECLARE
    old_reason CONSTANT text := 'Người gửi không được tự duyệt hồ sơ của mình.';
    tenant_id integer;
    step record;
    accounts integer[];
    issue text;
    event_id integer;
    changed_at timestamp(3);
BEGIN
    FOR tenant_id IN
        SELECT DISTINCT company_id FROM quy_trinh.buoc_xu_ly_quy_trinh
        WHERE trang_thai = 'BLOCKED' AND ly_do_tam_dung = old_reason
        ORDER BY company_id
    LOOP
        -- Use the same company and RBAC lock order as a workflow decision or reassignment.
        PERFORM id FROM chung.cong_ty WHERE id = tenant_id FOR UPDATE;
        PERFORM pg_advisory_xact_lock(260126, tenant_id);

        FOR step IN
            SELECT b.id, b.ho_so_quy_trinh_id, b.nguoi_duoc_giao_id, b.nhanh_song_song_id,
                   p.tinh_trang_lam_viec, m.ten
            FROM quy_trinh.buoc_xu_ly_quy_trinh b
            JOIN quy_trinh.ho_so_quy_trinh h ON h.id = b.ho_so_quy_trinh_id AND h.company_id = b.company_id
            JOIN quy_trinh.buoc_mau_quy_trinh m ON m.id = b.buoc_mau_quy_trinh_id AND m.company_id = b.company_id
            JOIN chung.nhan_su p ON p.id = b.nguoi_duoc_giao_id AND p.company_id = b.company_id
            WHERE b.company_id = tenant_id AND h.trang_thai = 'IN_PROGRESS'
              AND b.trang_thai = 'BLOCKED' AND b.ly_do_tam_dung = old_reason
              AND m.loai_buoc = 'APPROVAL' AND h.nguoi_gui_id = b.nguoi_duoc_giao_id
            ORDER BY h.id, b.id FOR UPDATE OF h, b
        LOOP
            -- workflowAccountWhere: VIEW (or MANAGE) and APPROVE on the same open account.
            SELECT ARRAY(
                SELECT a.id FROM chung.tai_khoan a
                JOIN phan_quyen.tai_khoan_vai_tro ar ON ar.account_id = a.id
                JOIN phan_quyen.vai_tro r ON r.id = ar.role_id AND r.company_id = a.company_id
                JOIN phan_quyen.vai_tro_quyen rp ON rp.role_id = r.id
                JOIN phan_quyen.quyen q ON q.id = rp.permission_id
                WHERE a.company_id = tenant_id AND a.employee_id = step.nguoi_duoc_giao_id
                  AND a.cho_phep_dang_nhap AND q.phan_he = 'WORKFLOW' AND q.pham_vi = 'ALL'
                GROUP BY a.id
                HAVING bool_or(q.hanh_dong IN ('VIEW', 'MANAGE')) AND bool_or(q.hanh_dong = 'APPROVE')
            ) INTO accounts;
            issue := CASE
                WHEN step.tinh_trang_lam_viec <> 'ACTIVE' THEN 'Người xử lý không còn ở trạng thái đang làm việc.'
                WHEN cardinality(accounts) = 0 THEN 'Người xử lý chưa có tài khoản đang mở đủ quyền xem và xử lý bước này.'
            END;
            changed_at := timezone('UTC', clock_timestamp());

            UPDATE quy_trinh.buoc_xu_ly_quy_trinh
            SET trang_thai = CASE WHEN issue IS NULL THEN 'PENDING'::quy_trinh."TrangThaiBuocQuyTrinh" ELSE trang_thai END,
                thoi_diem_bat_dau = CASE WHEN issue IS NULL THEN coalesce(thoi_diem_bat_dau, changed_at) ELSE thoi_diem_bat_dau END,
                ly_do_tam_dung = issue, updated_at = greatest(changed_at, updated_at + interval '1 ms')
            WHERE id = step.id;
            UPDATE quy_trinh.ho_so_quy_trinh
            SET updated_at = greatest(changed_at, updated_at + interval '1 ms')
            WHERE id = step.ho_so_quy_trinh_id;

            INSERT INTO quy_trinh.lich_su_quy_trinh
                (company_id, ho_so_quy_trinh_id, buoc_xu_ly_quy_trinh_id, ten_nguoi_thao_tac_luc_do,
                 hanh_dong, y_kien, chi_tiet, created_at, updated_at)
            VALUES (tenant_id, step.ho_so_quy_trinh_id, step.id, 'Hệ thống',
                CASE WHEN issue IS NULL THEN 'STEP_ASSIGNED' ELSE 'BLOCKED' END,
                coalesce(issue, 'Mở lại bước duyệt cho người gửi theo phân công của mẫu.'),
                jsonb_build_object('employeeId', step.nguoi_duoc_giao_id, 'nodeName', step.ten, 'branchId', step.nhanh_song_song_id),
                changed_at, changed_at)
            RETURNING id INTO event_id;

            IF issue IS NULL THEN
                INSERT INTO cong_viec.thong_bao_cong_viec
                    (company_id, ho_so_quy_trinh_id, lich_su_quy_trinh_id, tai_khoan_nhan_id, loai, updated_at)
                SELECT tenant_id, step.ho_so_quy_trinh_id, event_id, account_id, 'BUOC_QUY_TRINH', clock_timestamp()
                FROM unnest(accounts) AS account_id;
            END IF;
        END LOOP;
    END LOOP;
END;
$$;

COMMIT;
