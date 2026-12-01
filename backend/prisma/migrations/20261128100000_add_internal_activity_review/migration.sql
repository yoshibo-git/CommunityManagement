CREATE TABLE IF NOT EXISTS khoa_hoc (
    id_khoa_hoc INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ten_khoa_hoc VARCHAR(30) NOT NULL,
    PRIMARY KEY (id_khoa_hoc),
    UNIQUE KEY uq_khoa_hoc_ten (ten_khoa_hoc)
) ENGINE=InnoDB;

ALTER TABLE nguoi_dung
    ADD COLUMN id_khoa_hoc INT UNSIGNED NULL,
    ADD INDEX idx_nguoi_dung_khoa_hoc (id_khoa_hoc),
    ADD CONSTRAINT fk_nguoi_dung_khoa_hoc FOREIGN KEY (id_khoa_hoc)
        REFERENCES khoa_hoc (id_khoa_hoc) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE hoat_dong
    ADD COLUMN pham_vi VARCHAR(30) NULL,
    ADD COLUMN id_khoa VARCHAR(20) NULL,
    ADD COLUMN cong_van VARCHAR(500) NULL,
    ADD INDEX idx_hoat_dong_khoa (id_khoa),
    ADD CONSTRAINT fk_hoat_dong_khoa FOREIGN KEY (id_khoa)
        REFERENCES khoa (id_khoa) ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS hoat_dong_khoa_hoc (
    id_hoat_dong INT UNSIGNED NOT NULL,
    id_khoa_hoc INT UNSIGNED NOT NULL,
    PRIMARY KEY (id_hoat_dong, id_khoa_hoc),
    KEY idx_hdkh_khoa_hoc (id_khoa_hoc),
    CONSTRAINT fk_hdkh_hoat_dong FOREIGN KEY (id_hoat_dong)
        REFERENCES hoat_dong (id_hoat_dong) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_hdkh_khoa_hoc FOREIGN KEY (id_khoa_hoc)
        REFERENCES khoa_hoc (id_khoa_hoc) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS yeu_cau_duyet_hoat_dong (
    id_yeu_cau_duyet INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_hoat_dong INT UNSIGNED NOT NULL,
    id_nguoi_gui INT UNSIGNED NOT NULL,
    id_nguoi_duyet INT UNSIGNED NOT NULL,
    lan_gui INT UNSIGNED NOT NULL,
    trang_thai VARCHAR(30) NOT NULL DEFAULT 'pending',
    ly_do_tu_choi TEXT NULL,
    thoi_gian_gui DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    thoi_gian_xu_ly DATETIME NULL,
    anh_chup_ho_so JSON NOT NULL,
    ma_gui VARCHAR(36) NULL,
    PRIMARY KEY (id_yeu_cau_duyet),
    UNIQUE KEY uq_ycduyet_hoat_dong_lan (id_hoat_dong, lan_gui),
    UNIQUE KEY uq_ycduyet_nguoi_gui_ma (id_nguoi_gui, ma_gui),
    KEY idx_ycduyet_nguoi_gui (id_nguoi_gui),
    KEY idx_ycduyet_nguoi_duyet_trang_thai (id_nguoi_duyet, trang_thai),
    CONSTRAINT fk_ycduyet_hoat_dong FOREIGN KEY (id_hoat_dong)
        REFERENCES hoat_dong (id_hoat_dong) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ycduyet_nguoi_gui FOREIGN KEY (id_nguoi_gui)
        REFERENCES nguoi_dung (id_nguoi_dung) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_ycduyet_nguoi_duyet FOREIGN KEY (id_nguoi_duyet)
        REFERENCES nguoi_dung (id_nguoi_dung) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

ALTER TABLE thong_bao
    ADD COLUMN id_yeu_cau_duyet INT UNSIGNED NULL,
    ADD UNIQUE KEY uq_thong_bao_yeu_cau_loai (id_yeu_cau_duyet, loai_thong_bao),
    ADD CONSTRAINT fk_thong_bao_yeu_cau_duyet FOREIGN KEY (id_yeu_cau_duyet)
        REFERENCES yeu_cau_duyet_hoat_dong (id_yeu_cau_duyet) ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO vai_tro (ten_vai_tro, mo_ta)
VALUES ('sinh_vien', 'Sinh viên'), ('phong_ctsv', 'Phòng CTSV'), ('can_bo_khoa', 'Cán bộ khoa')
ON DUPLICATE KEY UPDATE ten_vai_tro = vai_tro.ten_vai_tro;

UPDATE nguoi_dung AS account
JOIN vai_tro AS previous ON previous.id_vai_tro = account.id_vai_tro AND previous.ten_vai_tro = 'user'
JOIN vai_tro AS student ON student.ten_vai_tro = 'sinh_vien'
SET account.id_vai_tro = student.id_vai_tro
WHERE account.loai_nguoi_dung = 'student';
