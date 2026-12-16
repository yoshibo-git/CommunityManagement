ALTER TABLE `de_xuat_hoat_dong`
  ADD COLUMN `tep_ke_hoach` VARCHAR(500) NULL,
  ADD COLUMN `ma_gui` VARCHAR(36) NULL,
  ADD UNIQUE INDEX `uq_de_xuat_ma_gui` (`ma_gui`);
