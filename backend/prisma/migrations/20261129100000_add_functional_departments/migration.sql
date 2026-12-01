-- RESTRICT on nguoi_dung.id_vai_tro stops this migration if the old role is in use.
START TRANSACTION;
DELETE FROM vai_tro WHERE ten_vai_tro = 'phong_ctsv';
INSERT INTO vai_tro (ten_vai_tro, mo_ta)
VALUES ('can_bo_chuc_nang', 'Cán bộ chức năng')
ON DUPLICATE KEY UPDATE mo_ta = 'Cán bộ chức năng';
COMMIT;

CREATE TABLE phong_ban (
    id_phong_ban VARCHAR(20) NOT NULL,
    ten_phong_ban VARCHAR(150) NOT NULL,
    PRIMARY KEY (id_phong_ban)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci ENGINE=InnoDB;

INSERT INTO phong_ban (id_phong_ban, ten_phong_ban)
VALUES ('CTSV', 'Phòng CTSV');

ALTER TABLE nguoi_dung
    ADD COLUMN id_phong_ban VARCHAR(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
    ADD INDEX idx_nguoi_dung_phong_ban (id_phong_ban),
    ADD CONSTRAINT fk_nguoi_dung_phong_ban FOREIGN KEY (id_phong_ban)
        REFERENCES phong_ban (id_phong_ban) ON DELETE SET NULL ON UPDATE CASCADE;
