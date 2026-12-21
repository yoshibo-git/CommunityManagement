import { BadRequestException, Body, Controller, Get, Header, Headers, Param, ParseIntPipe, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { maxFaceImageBytes } from '../auth/face-enrollment';
import { AttendanceService, type AttendanceLocation, type SessionConfiguration } from './attendance.service';
import { SessionConfigurationDto } from './attendance-configuration';

class AttendanceReviewDto {
  @IsInt() @Min(1) @Max(4294967295) registrationId!: number;
  @IsIn(['check_in', 'check_out']) type!: 'check_in' | 'check_out';
  @IsString() @Matches(/^[a-f0-9]{64}$/) revision!: string;
}

class AttendanceLocationDto implements AttendanceLocation {
  @IsNumber() @Min(-90) @Max(90) latitude!: number;
  @IsNumber() @Min(-180) @Max(180) longitude!: number;
  @IsNumber() @Min(0) accuracy!: number;
  @IsInt() @Min(0) timestamp!: number;
}

class PrepareAttendanceDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt() @Min(1) @Max(4294967295) sessionId?: number;
}

class UpdateSessionConfigurationDto extends SessionConfigurationDto {
  @IsString() @MinLength(1) @MaxLength(64) revision!: string;
}
class CancelSessionConfigurationDto {
  @IsIn(['check_in', 'check_out']) type!: SessionConfiguration['type'];
  @IsString() @Matches(/^[a-f0-9]{64}$/) revision!: string;
}
class DraftSessionConfigurationDto extends SessionConfigurationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Matches(/^[a-f0-9]{64}$/) revision?: string;
}
class DraftSessionsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2)
  @ValidateNested({ each: true }) @Type(() => DraftSessionConfigurationDto)
  sessions!: DraftSessionConfigurationDto[];
}

@Controller()
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService, private readonly auth: AuthService) {}

  @Get('attendance-sessions/:id/qr') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  issueQr(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.attendance.issueQr(request.principal, id);
  }

  @Post('activities/:id/attendance-sessions/:sessionId/open') @UseGuards(SessionGuard)
  openSession(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Param('sessionId', ParseIntPipe) sessionId: number) {
    this.auth.assertOrigin(request);
    return this.attendance.openScheduledSession(request.principal, id, sessionId);
  }

  @Get('activities/:id/attendance-link') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  validateLink(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Headers('x-attendance-qr') token?: string) {
    return this.attendance.validateQrLink(request.principal, id, token ?? '');
  }

  @Post('activities/:id/attendance/prepare') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  prepareFromActivity(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: PrepareAttendanceDto) {
    this.auth.assertOrigin(request);
    return this.attendance.prepareFromActivity(request.principal, id, body?.sessionId);
  }

  @Post('activities/:id/attendance/face') @UseGuards(SessionGuard)
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: maxFaceImageBytes, files: 1, fields: 0, parts: 2 } }))
  verifyFace(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @Headers('x-attendance-proof') proof: string | undefined, @UploadedFile() image: { buffer: Buffer } | undefined) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    if (!image?.buffer.length) throw new BadRequestException({ code: 'FACE_IMAGE_INVALID', message: 'Vui lòng chụp một ảnh khuôn mặt.' });
    return this.attendance.verifyFace(request.principal, id, proof ?? '', image.buffer);
  }

  @Post('activities/:id/attendance/gps') @UseGuards(SessionGuard)
  verifyGps(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @Headers('x-attendance-proof') proof: string | undefined, @Body() body: AttendanceLocationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.verifyLocation(request.principal, id, proof ?? '', body);
  }

  @Post('activities/:id/attendance/confirm') @UseGuards(SessionGuard)
  confirm(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Headers('x-attendance-proof') proof?: string) {
    this.auth.assertOrigin(request);
    return this.attendance.confirm(request.principal, id, proof ?? '');
  }

  @Post('activities/:id/attendance-test/face') @UseGuards(SessionGuard)
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: maxFaceImageBytes, files: 1, fields: 0, parts: 2 } }))
  verifyTestFace(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @UploadedFile() image: { buffer: Buffer } | undefined) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    if (!image?.buffer.length) throw new BadRequestException({ code: 'FACE_IMAGE_INVALID', message: 'Vui lòng chụp một ảnh khuôn mặt.' });
    return this.attendance.verifyTestFace(request.principal, id, image.buffer);
  }

  @Post('activities/:id/attendance-test/gps') @UseGuards(SessionGuard)
  verifyTestLocation(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: AttendanceLocationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.verifyTestLocation(request.principal, id, body);
  }

  @Get('activities/:id/attendance-review') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  readResults(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.attendance.readResults(request.principal, id);
  }

  @Patch('activities/:id/attendance-review') @UseGuards(SessionGuard)
  addResult(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: AttendanceReviewDto) {
    this.auth.assertOrigin(request);
    return this.attendance.addResult(request.principal, id, body);
  }

  @Post('activities/:id/attendance-sessions') @UseGuards(SessionGuard)
  configure(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: SessionConfigurationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.configure(request.principal, id, body);
  }
  @Patch('activities/:id/attendance-sessions') @UseGuards(SessionGuard)
  updateConfiguration(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateSessionConfigurationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.configure(request.principal, id, body, body.revision);
  }
  @Post('activities/:id/attendance-sessions/cancel') @UseGuards(SessionGuard)
  cancelConfiguration(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: CancelSessionConfigurationDto) {
    this.auth.assertOrigin(request);
    return this.attendance.cancelConfiguration(request.principal, id, body.type, body.revision);
  }
  @Post('activities/:id/attendance-sessions/draft') @UseGuards(SessionGuard)
  configureDraft(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: DraftSessionsDto) {
    this.auth.assertOrigin(request);
    return this.attendance.configureDraftSessions(request.principal, id, body.sessions);
  }
}
