import { BadRequestException, Body, CallHandler, Controller, Delete, ExecutionContext, Get, Header, Injectable, NestInterceptor, Param, ParseIntPipe, Patch, Post, Query, Req, StreamableFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { IncomingMessage } from 'node:http';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { ActivitiesService } from './activities.service';
import { activityImageLimit, activityPlanLimit, taskEvidenceLimit, type ActivityImageUpload } from './activity-image';
import { SessionConfigurationDto } from '../attendance/attendance-configuration';

const draftUpload = FileFieldsInterceptor([{ name: 'image', maxCount: 1 }, { name: 'plan', maxCount: 1 }, { name: 'letter', maxCount: 1 }], { limits: { fileSize: activityImageLimit, fieldSize: 65536, fields: 1, files: 3, parts: 5 } });
const spreadsheetUpload = FileFieldsInterceptor([{ name: 'plan', maxCount: 1 }], { limits: { fileSize: activityPlanLimit, fields: 0, files: 1, parts: 2 } });
const taskEvidenceUpload = FileFieldsInterceptor([{ name: 'evidence', maxCount: 1 }], { limits: { fileSize: taskEvidenceLimit + 1, fields: 0, files: 1, parts: 2 } });
type DraftFiles = { image?: ActivityImageUpload[]; plan?: ActivityImageUpload[]; letter?: ActivityImageUpload[] };
const isMultipart = (request: IncomingMessage) => request.headers['content-type']?.startsWith('multipart/form-data');

@Injectable()
class DraftPayload implements NestInterceptor {
  constructor(private readonly auth: AuthService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<AuthRequest & { body: Record<string, unknown> }>();
    this.auth.assertOrigin(request, isMultipart(request) ? 'multipart/form-data' : 'application/json');
    if (isMultipart(request)) {
      try {
        const body: unknown = JSON.parse(typeof request.body?.draft === 'string' ? request.body.draft : '');
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
        request.body = body as Record<string, unknown>;
      } catch { throw new BadRequestException(); }
    }
    return next.handle();
  }
}

class DraftAssignmentDto {
  @IsString() @Matches(/\S/) @MaxLength(255) name!: string;
  @IsInt() @Min(1) @Max(4294967295) userId!: number;
  @IsIn(['leader', 'member', 'logistics']) type!: 'leader' | 'member' | 'logistics';
  @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
}

export class DraftDto {
  @IsOptional() @IsInt() @Min(1) @Max(4294967295) proposalId?: number;
  @IsOptional() @IsBoolean() submitReview?: boolean;
  @IsOptional() @IsUUID('4') submissionId?: string;
  @IsOptional() @IsBoolean() removeLetter?: boolean;
  @IsOptional() @IsIn(['khoa', 'khoa_hoc', 'toan_truong']) scope?: 'khoa' | 'khoa_hoc' | 'toan_truong';
  @IsOptional() @IsString() @Matches(/\S/) @MaxLength(20) facultyId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsInt({ each: true }) @Min(1, { each: true }) @Max(4294967295, { each: true }) cohortIds?: number[];
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray() @ArrayMaxSize(2) @ValidateNested({ each: true }) @Type(() => SessionConfigurationDto)
  attendanceSessions?: SessionConfigurationDto[];
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsBoolean() publish?: boolean;
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsBoolean() removePlan?: boolean;
  @IsOptional() @IsString() @MaxLength(4000) locationNote?: string | null;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => DraftAssignmentDto)
  assignments?: DraftAssignmentDto[];
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsBoolean() saveAssignments?: boolean;
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsBoolean() removeImage?: boolean;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray() @IsIn(['leader', 'member', 'logistics'], { each: true }) assignmentTypes?: ('leader' | 'member' | 'logistics')[];
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(255) name!: string;
  @IsOptional() @IsString() @MaxLength(10000) description?: string | null;
  @IsOptional() @IsDateString({ strict: true }) @MaxLength(40) startAt?: string | null;
  @IsOptional() @IsDateString({ strict: true }) @MaxLength(40) endAt?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) location?: string | null;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number | null;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(4294967295) capacity?: number | null;
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsInt() @Min(0) @Max(2147483647) points?: number;
  // Accepted for older API clients. The service determines this flag.
  @ValidateIf((_object, value: unknown) => value !== undefined) @IsBoolean() requiresCheckout?: boolean;
}
export class UpdateDraftDto extends DraftDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) revision!: string;
}
class AssigneeQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsIn(['staff', 'leader']) role?: 'staff' | 'leader';
}
class CancelActivityDto { @IsString() @Matches(/\S/) @MaxLength(1000) reason!: string; }
export class TaskRequestDto {
  @IsIn(['transfer', 'extension']) kind!: 'transfer' | 'extension';
  @IsString() @Matches(/\S/) @MaxLength(1000) reason!: string;
  @ValidateIf((body, value) => body.kind === 'extension' || value !== undefined)
  @IsDateString({ strict: true }) @Matches(/T\d\d:\d\d:00(?:\.000)?Z$/) deadlineAt?: string;
}
export class TaskRequestDecisionDto {
  @IsIn(['approved', 'rejected']) decision!: 'approved' | 'rejected';
  @ValidateIf((_body, value) => value !== undefined) @IsInt() @Min(1) @Max(4294967295) replacementId?: number;
  @ValidateIf((body, value) => body.decision === 'rejected' || value !== undefined)
  @IsString() @Matches(/\S/) @MaxLength(1000) reason?: string;
}
class WithdrawReviewDto { @IsInt() @Min(1) @Max(4294967295) reviewId!: number; }
class ReviewDecisionDto {
  @IsIn(['approved', 'rejected']) decision!: 'approved' | 'rejected';
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activities: ActivitiesService, private readonly auth: AuthService) {}
  @Get('scope-options') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  scopeOptions(@Req() request: AuthRequest) { return this.activities.scopeOptions(request.principal); }
  @Post('spreadsheet') @UseGuards(SessionGuard) @UseInterceptors(spreadsheetUpload) @Header('Cache-Control', 'no-store')
  spreadsheet(@Req() request: AuthRequest, @Query('preview') preview?: string, @UploadedFiles() files?: DraftFiles) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    return this.activities.readSpreadsheet(request.principal, files?.plan?.[0], preview === '1');
  }
  @Post('evidence-spreadsheet-preview') @UseGuards(SessionGuard) @UseInterceptors(taskEvidenceUpload) @Header('Cache-Control', 'no-store')
  evidenceSpreadsheetPreview(@Req() request: AuthRequest, @UploadedFiles() files?: { evidence?: ActivityImageUpload[] }) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    return this.activities.previewEvidenceSpreadsheet(request.principal, files?.evidence?.[0]);
  }
  @Get('reviews') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  reviews(@Req() request: AuthRequest) { return this.activities.reviews(request.principal); }
  @Get('reviews/:reviewId') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  review(@Req() request: AuthRequest, @Param('reviewId', ParseIntPipe) id: number) {
    return this.activities.review(request.principal, id);
  }
  @Post('reviews/:reviewId/decision') @UseGuards(SessionGuard)
  decideReview(@Req() request: AuthRequest, @Param('reviewId', ParseIntPipe) id: number, @Body() body: ReviewDecisionDto) {
    this.auth.assertOrigin(request);
    return this.activities.decideReview(request.principal, id, body.decision, body.reason);
  }
  @Get('reviews/:reviewId/documents/:kind') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store') @Header('X-Content-Type-Options', 'nosniff')
  async reviewDocument(@Req() request: AuthRequest, @Param('reviewId', ParseIntPipe) id: number, @Param('kind') kind: string, @Query('preview') preview?: string) {
    if (kind !== 'plan' && kind !== 'letter') throw new BadRequestException();
    const { data, extension, name } = await this.activities.reviewDocument(request.principal, id, kind);
    const filename = encodeURIComponent(name ?? `${kind}${extension}`).replace(/['()*]/g, (character) => '%' + character.charCodeAt(0).toString(16));
    const inline = extension === '.pdf' && preview === '1';
    return new StreamableFile(data, {
      type: inline ? 'application/pdf' : 'application/octet-stream',
      disposition: `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
    });
  }
  @Get('assignees') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  assignees(@Req() request: AuthRequest, @Query() query: AssigneeQuery) { return this.activities.assignees(request.principal, query.search, query.role); }
  @Get(':id/editor') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  read(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) { return this.activities.read(request.principal, id); }
  @Get(':id/image') @Header('Cache-Control', 'no-store') @Header('X-Content-Type-Options', 'nosniff')
  async image(@Req() request: IncomingMessage, @Param('id', ParseIntPipe) id: number) {
    const { data, mime } = await this.activities.image(request, id);
    return new StreamableFile(data, { type: mime });
  }
  @Get(':id/plan') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store') @Header('X-Content-Type-Options', 'nosniff')
  async plan(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Query('preview') preview?: string) {
    const { data, extension, name } = await this.activities.plan(request.principal, id);
    const filename = encodeURIComponent(name ?? `ke-hoach-hoat-dong${extension}`).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16));
    const inlinePdf = extension === '.pdf' && preview === '1';
    return new StreamableFile(data, {
      type: inlinePdf ? 'application/pdf' : 'application/octet-stream',
      disposition: `${inlinePdf ? 'inline' : 'attachment'}; filename="ke-hoach-hoat-dong${extension}"; filename*=UTF-8''${filename}`,
    });
  }
  @Post() @UseGuards(SessionGuard) @UseInterceptors(draftUpload, DraftPayload)
  create(@Req() request: AuthRequest, @Body() body: DraftDto, @UploadedFiles() files?: DraftFiles) {
    return this.activities.save(request.principal, body, undefined, undefined, files?.image?.[0], files?.plan?.[0], files?.letter?.[0]);
  }
  @Patch(':id') @UseGuards(SessionGuard) @UseInterceptors(draftUpload, DraftPayload)
  update(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: UpdateDraftDto, @UploadedFiles() files?: DraftFiles) {
    return this.activities.save(request.principal, body, id, body.revision, files?.image?.[0], files?.plan?.[0], files?.letter?.[0]);
  }
  @Post(':id/withdraw-review') @UseGuards(SessionGuard)
  withdrawReview(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: WithdrawReviewDto) {
    this.auth.assertOrigin(request);
    return this.activities.withdrawReview(request.principal, id, body.reviewId);
  }
  @Post(':id/cancel') @UseGuards(SessionGuard)
  cancel(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: CancelActivityDto) {
    this.auth.assertOrigin(request);
    return this.activities.cancel(request.principal, id, body.reason.trim());
  }
  @Post(':id/end-early') @UseGuards(SessionGuard)
  endEarly(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.activities.transitionOngoing(request.principal, id, 'pending_completed');
  }
  @Post(':id/incident') @UseGuards(SessionGuard)
  reportIncident(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: CancelActivityDto) {
    this.auth.assertOrigin(request);
    return this.activities.transitionOngoing(request.principal, id, 'pending_issues', body.reason.trim());
  }
  @Post(':id/resume') @UseGuards(SessionGuard)
  resume(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.activities.transitionOngoing(request.principal, id, 'progress');
  }
  @Post(':id/close-incident') @UseGuards(SessionGuard)
  closeIncident(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.activities.transitionOngoing(request.principal, id, 'issues');
  }
  @Post(':id/finalize') @UseGuards(SessionGuard)
  finalize(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.activities.finalize(request.principal, id);
  }
  @Post(':id/tasks/:taskId/accept') @UseGuards(SessionGuard)
  acceptTask(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @Param('taskId', ParseIntPipe) taskId: number) {
    this.auth.assertOrigin(request);
    return this.activities.acceptTask(request.principal, id, taskId);
  }

  @Post(':id/tasks/:taskId/requests') @UseGuards(SessionGuard)
  requestChange(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @Param('taskId', ParseIntPipe) taskId: number, @Body() body: TaskRequestDto) {
    this.auth.assertOrigin(request);
    return this.activities.requestTaskChange(request.principal, id, taskId, body);
  }

  @Post(':id/tasks/:taskId/requests/:requestId/decision') @UseGuards(SessionGuard)
  decideChange(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Param('taskId', ParseIntPipe) taskId: number,
    @Param('requestId', ParseIntPipe) requestId: number, @Body() body: TaskRequestDecisionDto) {
    this.auth.assertOrigin(request);
    return this.activities.decideTaskChange(request.principal, id, taskId, requestId, body);
  }

  @Get(':id/tasks/:taskId/evidence') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store') @Header('X-Content-Type-Options', 'nosniff')
  async taskEvidence(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Param('taskId', ParseIntPipe) taskId: number) {
    const { data, mime, name } = await this.activities.taskEvidence(request.principal, id, taskId);
    return new StreamableFile(data, { type: mime, disposition: `attachment; filename="${name}"` });
  }

  @Post(':id/tasks/:taskId/complete') @UseGuards(SessionGuard) @UseInterceptors(taskEvidenceUpload)
  completeTask(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Param('taskId', ParseIntPipe) taskId: number,
    @Body('action') action?: string, @UploadedFiles() files?: { evidence?: ActivityImageUpload[] }) {
    this.auth.assertOrigin(request, isMultipart(request) ? 'multipart/form-data' : 'application/json');
    if (action !== undefined && (action !== 'approve' || isMultipart(request))) throw new BadRequestException();
    return this.activities.completeTask(request.principal, id, taskId, files?.evidence?.[0], action === 'approve');
  }
  @Delete(':id') @UseGuards(SessionGuard)
  remove(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.activities.removeDraft(request.principal, id);
  }
}
