-- Approved scope: active functional officers 58 (CTSV) and 66 (PTC).
-- A duplicate guard key is an intentional failure. Run with stop-on-error
-- on one connection. On failure, close the connection or issue ROLLBACK.
-- Data rollback after commit requires separate approval: lock and recheck
-- these same two accounts, including their original role, unit and status.
-- If both still hold truong_phong and neither unit has a conflicting holder,
-- restore truong_phong_ctsv on those two IDs only, verify two rows, and commit.

CREATE TEMPORARY TABLE _cm_leadership_migration_guard (
    check_key VARCHAR(80) NOT NULL PRIMARY KEY
) ENGINE = InnoDB;

INSERT INTO _cm_leadership_migration_guard (check_key) VALUES
    ('ERR_EXPECTED_ACCOUNT_CHANGED'),
    ('ERR_UNEXPECTED_LEGACY_CODE'),
    ('ERR_POSITION_CONFLICT'),
    ('ERR_UPDATED_ROW_COUNT'),
    ('ERR_POST_UPDATE_VERIFICATION');

SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;

-- Serialize with account provisioning and department leadership updates.
SELECT id_vai_tro
FROM vai_tro
WHERE ten_vai_tro IN ('can_bo_chuc_nang', 'can_bo_khoa')
ORDER BY id_vai_tro
FOR UPDATE;

-- Lock the approved rows and the ranges used by the legacy and vacancy checks.
SELECT id_nguoi_dung
FROM nguoi_dung
WHERE id_nguoi_dung IN (58, 66)
   OR RIGHT(loai_nguoi_dung, 5) = '_ctsv'
   OR (id_phong_ban IN ('CTSV', 'PTC') AND loai_nguoi_dung = 'truong_phong')
ORDER BY id_nguoi_dung
FOR UPDATE;

INSERT INTO _cm_leadership_migration_guard (check_key)
SELECT IF(COUNT(*) = 2, 'OK_EXPECTED_ACCOUNTS', 'ERR_EXPECTED_ACCOUNT_CHANGED')
FROM nguoi_dung AS account
JOIN vai_tro AS role ON role.id_vai_tro = account.id_vai_tro
JOIN phong_ban AS unit ON unit.id_phong_ban = account.id_phong_ban
WHERE ((account.id_nguoi_dung = 58 AND unit.id_phong_ban = 'CTSV')
    OR (account.id_nguoi_dung = 66 AND unit.id_phong_ban = 'PTC'))
  AND role.ten_vai_tro = 'can_bo_chuc_nang'
  AND account.trang_thai = 'active'
  AND CAST(account.loai_nguoi_dung AS BINARY) = 'truong_phong_ctsv';

INSERT INTO _cm_leadership_migration_guard (check_key)
SELECT IF(COUNT(*) = 2, 'OK_LEGACY_SCOPE', 'ERR_UNEXPECTED_LEGACY_CODE')
FROM nguoi_dung
WHERE RIGHT(loai_nguoi_dung, 5) = '_ctsv';

INSERT INTO _cm_leadership_migration_guard (check_key)
SELECT IF(COUNT(*) = 0, 'OK_TARGET_POSITIONS', 'ERR_POSITION_CONFLICT')
FROM nguoi_dung
WHERE id_phong_ban IN ('CTSV', 'PTC')
  AND loai_nguoi_dung = 'truong_phong';

UPDATE nguoi_dung AS account
JOIN vai_tro AS role ON role.id_vai_tro = account.id_vai_tro
JOIN phong_ban AS unit ON unit.id_phong_ban = account.id_phong_ban
SET account.loai_nguoi_dung = 'truong_phong'
WHERE ((account.id_nguoi_dung = 58 AND unit.id_phong_ban = 'CTSV')
    OR (account.id_nguoi_dung = 66 AND unit.id_phong_ban = 'PTC'))
  AND role.ten_vai_tro = 'can_bo_chuc_nang'
  AND account.trang_thai = 'active'
  AND CAST(account.loai_nguoi_dung AS BINARY) = 'truong_phong_ctsv';

INSERT INTO _cm_leadership_migration_guard (check_key)
VALUES (IF(ROW_COUNT() = 2, 'OK_UPDATED_ROW_COUNT', 'ERR_UPDATED_ROW_COUNT'));

INSERT INTO _cm_leadership_migration_guard (check_key)
SELECT IF(COUNT(*) = 2, 'OK_POST_UPDATE_ACCOUNTS', 'ERR_POST_UPDATE_VERIFICATION')
FROM nguoi_dung AS account
JOIN vai_tro AS role ON role.id_vai_tro = account.id_vai_tro
JOIN phong_ban AS unit ON unit.id_phong_ban = account.id_phong_ban
WHERE ((account.id_nguoi_dung = 58 AND unit.id_phong_ban = 'CTSV')
    OR (account.id_nguoi_dung = 66 AND unit.id_phong_ban = 'PTC'))
  AND role.ten_vai_tro = 'can_bo_chuc_nang'
  AND account.trang_thai = 'active'
  AND CAST(account.loai_nguoi_dung AS BINARY) = 'truong_phong';

INSERT INTO _cm_leadership_migration_guard (check_key)
SELECT IF(COUNT(*) = 0, 'OK_NO_LEGACY_CODE', 'ERR_POST_UPDATE_VERIFICATION')
FROM nguoi_dung
WHERE RIGHT(loai_nguoi_dung, 5) = '_ctsv';

COMMIT;
DROP TEMPORARY TABLE _cm_leadership_migration_guard;
