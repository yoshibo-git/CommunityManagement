import { BadRequestException } from '@nestjs/common';

export function validateScheduleTime(value: Date, saved?: Date) {
  const timestamp = value.getTime();
  if (Number.isFinite(timestamp) && (timestamp % (5 * 60_000) === 0 || timestamp === saved?.getTime())) return;
  throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Chọn giờ theo bước 5 phút.' });
}
