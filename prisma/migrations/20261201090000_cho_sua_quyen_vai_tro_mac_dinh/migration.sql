BEGIN;

DROP TRIGGER chan_cap_quyen_default ON phan_quyen.vai_tro_quyen;
DROP FUNCTION public.chan_cap_quyen_default();

COMMIT;
