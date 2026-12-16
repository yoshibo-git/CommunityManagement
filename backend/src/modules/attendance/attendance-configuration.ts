import { BadRequestException, ConflictException } from '@nestjs/common';
import { IsISO8601, IsIn, IsInt, Matches, Max, Min } from 'class-validator';

export const checkoutGraceMs = 60 * 60 * 1000;
export const maxAttendanceRadius = 1000;

export class SessionConfigurationDto {
  @IsIn(['check_in', 'check_out']) type!: 'check_in' | 'check_out';
  @IsISO8601({ strict: true, strictSeparator: true }) @Matches(/T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/) startAt!: string;
  @IsISO8601({ strict: true, strictSeparator: true }) @Matches(/T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/) endAt!: string;
  @IsInt() @Min(30) @Max(maxAttendanceRadius) radius!: number;
}

export function validateSessionWindow(type: SessionConfigurationDto['type'], start: Date, end: Date, activityStart: Date, activityEnd: Date) {
  const twoHours = 2 * 60 * 60 * 1000;
  const minStart = activityStart.getTime() - (type === 'check_in' ? twoHours : 0);
  const maxEnd = activityEnd.getTime() + (type === 'check_out' ? checkoutGraceMs : 0);
  if (type === 'check_out' && end.getTime() > maxEnd) {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Phiên Check-out phải kết thúc chậm nhất 1 giờ sau khi hoạt động kết thúc.' });
  }
  if (!(end.getTime() - start.getTime() >= 5 * 60 * 1000 && start.getTime() >= minStart && end.getTime() <= maxEnd)) {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Phiên phải dài ít nhất 5 phút và đúng khung giờ của hoạt động.' });
  }
}

export function validateSessionStart(start: Date) {
  if (start.getTime() <= Date.now()) {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Giờ bắt đầu phiên phải nằm trong tương lai.' });
  }
}

export function validateAttendanceOrder(checkInEnd?: Date, checkOutStart?: Date) {
  if (checkInEnd && checkOutStart && checkOutStart < checkInEnd) {
    throw new ConflictException({ code: 'STATE_CONFLICT', message: 'Check-out chỉ được bắt đầu từ lúc phiên Check-in kết thúc.' });
  }
}
