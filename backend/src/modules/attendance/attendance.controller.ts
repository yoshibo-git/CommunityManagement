import { BadRequestException, Body, Controller, Get, Header, Param, ParseIntPipe, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsISO8601, IsIn, IsInt, IsNumber, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { maxFaceImageBytes } from '../auth/face-enrollment';
import { AttendanceService, type AttendanceLocation, type SessionConfiguration } from './attendance.service';

class AttendanceLocationDto implements AttendanceLocation {
  @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @IsNumber() @Min(0) accuracy!: number;
  @IsInt() @Min(0) timestamp!: number;
}

class SessionConfigurationDto implements SessionConfiguration {
  @IsIn(['check_in', 'check_out']) type!: SessionConfiguration['type'];
  @IsISO8601({ strict: true, strictSeparator: true }) @Matches(/T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/) startAt!: string;
  @IsISO8601({ strict: true, strictSeparator: true }) @Matches(/T\d{2}:\d{2}:\d{2}(?:\.000)?Z$/) endAt!: string;
  @IsInt() @Min(30) @Max(300) radius!: number;
}
class UpdateSessionConfigurationDto extends SessionConfigurationDto {
  @IsString() @MinLength(1) @MaxLength(64) revision!: string;
}
class CancelSessionConfigurationDto {
  @IsIn(['check_in', 'check_out']) type!: SessionConfiguration['type'];
  @IsString() @Matches(/^[a-f0-9]{64}$/) revision!: string;
}

@Controller('activities')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService, private readonly auth: AuthService) {}

  @Post(':id/attendance-test/face') @UseGuards(SessionGuard)
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: maxFaceImageBytes, files: 1, fields: 0, parts: 2 } }))
  verifyTestFace(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @UploadedFile() image: { buffer: Buffer } | undefined) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    if (!image?.buffer.length) throw new BadRequestException({ code: 'FACE_IMAGE_INVALID', message: 'Vui lòng chụp một ảnh khuôn mặt.' });
    return this.attendance.verifyTestFace(request.principal, id, image.buffer);
  }

  @Post(':id/attendance-test/gps') @UseGuards(SessionGuard)
  verifyTestLocation(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: AttendanceLocationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.verifyTestLocation(request.principal, id, body);
  }

  @Get(':id/attendance-review') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  readResults(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.attendance.readResults(request.principal, id);
  }

  @Post(':id/attendance-sessions') @UseGuards(SessionGuard)
  configure(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: SessionConfigurationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.configure(request.principal, id, body);
  }
  @Patch(':id/attendance-sessions') @UseGuards(SessionGuard)
  updateConfiguration(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateSessionConfigurationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.configure(request.principal, id, body, body.revision);
  }
  @Post(':id/attendance-sessions/cancel') @UseGuards(SessionGuard)
  cancelConfiguration(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: CancelSessionConfigurationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.cancelConfiguration(request.principal, id, body.type, body.revision);
  }
}
