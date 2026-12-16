import { Body, Controller, Get, Header, Param, ParseIntPipe, Post, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { EvidenceFile, evidenceLimit } from './evidence-file';
import { EvidenceService } from './evidence.service';

class SubmitEvidenceDto {
  @IsString() @MaxLength(255) name!: string;
  @IsString() @MaxLength(200) organization!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsString() @MaxLength(65535) description!: string;
  @IsOptional() @IsString() proposedPoints?: string;
}

class ApproveEvidenceDto {
  @IsInt() @Min(1) @Max(2147483647) points!: number;
}

class RejectEvidenceDto {
  @IsString() @MaxLength(2000) reason!: string;
}

@Controller('evidence')
@UseGuards(SessionGuard)
export class EvidenceController {
  constructor(private readonly service: EvidenceService, private readonly auth: AuthService) {}

  @Get() @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthRequest) {
    return this.service.list(request.principal);
  }

  @Post()
  @UseInterceptors(FileInterceptor('evidence', { limits: { files: 1, fields: 5, parts: 7, fieldSize: 65536, fileSize: evidenceLimit + 1 } }))
  submit(@Req() request: AuthRequest, @Body() input: SubmitEvidenceDto, @UploadedFile() file?: EvidenceFile) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    return this.service.submit(request.principal, input, file);
  }

  @Post(':id/approve')
  approve(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() input: ApproveEvidenceDto) {
    this.auth.assertOrigin(request);
    return this.service.review(request.principal, id, { status: 'approved', points: input.points });
  }

  @Post(':id/reject')
  reject(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() input: RejectEvidenceDto) {
    this.auth.assertOrigin(request);
    return this.service.review(request.principal, id, { status: 'rejected', reason: input.reason });
  }

  @Get(':id/file') @Header('Cache-Control', 'private, no-store') @Header('X-Content-Type-Options', 'nosniff')
  async file(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    const { data, type, extension } = await this.service.file(request.principal, id);
    return new StreamableFile(data, { type, disposition: `inline; filename="minh-chung-${id}.${extension}"` });
  }
}
