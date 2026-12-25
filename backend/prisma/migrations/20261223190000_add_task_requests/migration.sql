ALTER TABLE `phan_cong_nhiem_vu` ADD COLUMN `han_nop_minh_chung` DATETIME(3) NULL;

CREATE TABLE `yeu_cau_nhiem_vu` (
    `id_yeu_cau` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `id_phan_cong` INTEGER UNSIGNED NOT NULL,
    `id_nguoi_gui` INTEGER UNSIGNED NOT NULL,
    `id_nguoi_duyet` INTEGER UNSIGNED NULL,
    `id_nguoi_moi` INTEGER UNSIGNED NULL,
    `loai` VARCHAR(16) NOT NULL,
    `ly_do` VARCHAR(1000) NOT NULL,
    `han_cu` DATETIME(3) NOT NULL,
    `han_de_xuat` DATETIME(3) NULL,
    `trang_thai` VARCHAR(16) NOT NULL DEFAULT 'pending',
    `phan_hoi` VARCHAR(1000) NULL,
    `thoi_gian_gui` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `thoi_gian_duyet` DATETIME(3) NULL,
    PRIMARY KEY (`id_yeu_cau`),
    INDEX `idx_ycnv_task` (`id_phan_cong`, `id_yeu_cau`),
    INDEX `idx_ycnv_sender` (`id_nguoi_gui`),
    INDEX `idx_ycnv_reviewer` (`id_nguoi_duyet`),
    INDEX `idx_ycnv_replacement` (`id_nguoi_moi`),
    CONSTRAINT `fk_ycnv_task` FOREIGN KEY (`id_phan_cong`) REFERENCES `phan_cong_nhiem_vu`(`id_phan_cong`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_ycnv_sender` FOREIGN KEY (`id_nguoi_gui`) REFERENCES `nguoi_dung`(`id_nguoi_dung`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_ycnv_reviewer` FOREIGN KEY (`id_nguoi_duyet`) REFERENCES `nguoi_dung`(`id_nguoi_dung`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `fk_ycnv_replacement` FOREIGN KEY (`id_nguoi_moi`) REFERENCES `nguoi_dung`(`id_nguoi_dung`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
