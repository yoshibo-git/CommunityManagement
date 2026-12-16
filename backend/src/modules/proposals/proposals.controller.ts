import { BadRequestException, Body, Controller, Get, Header, Param, ParseIntPipe, Post, Query, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { IncomingMessage } from 'node:http';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { activityPlanLimit, type ActivityImageUpload } from '../activities/activity-image';
import { ProposalIntakeDto, ProposalsService } from './proposals.service';

@Controller('proposals')
export class ProposalsController {
  constructor(private readonly proposals: ProposalsService, private readonly auth: AuthService) {}

  @Post('public') @Header('Cache-Control', 'no-store')
  @UseInterceptors(FileInterceptor('plan', { limits: { fileSize: activityPlanLimit + 1, fields: 11, files: 1, parts: 13, fieldSize: 12000 } }))
  submit(@Req() request: IncomingMessage, @Body() body: ProposalIntakeDto, @UploadedFile() plan?: ActivityImageUpload) {
    this.auth.assertOrigin(request, 'multipart/form-data');
    if (!plan) throw new BadRequestException('Đính kèm tệp kế hoạch hoạt động.');
    return this.proposals.submit(body, plan);
  }

  @Get() @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthRequest, @Query('before', new ParseIntPipe({ optional: true })) before?: number) {
    if (before !== undefined && (before < 1 || before > 4294967295)) throw new BadRequestException();
    return this.proposals.list(request.principal, before);
  }

  @Get(':id') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  read(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.proposals.read(request.principal, id);
  }

  @Get(':id/plan') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store') @Header('X-Content-Type-Options', 'nosniff')
  async plan(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    const { data, extension, name } = await this.proposals.plan(request.principal, id);
    const filename = encodeURIComponent(name ?? `ke-hoach${extension}`).replace(/['()*]/g, (character) => '%' + character.charCodeAt(0).toString(16));
    return new StreamableFile(data, { type: 'application/octet-stream', disposition: `attachment; filename*=UTF-8''${filename}` });
  }
}
