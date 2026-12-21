import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { WorkspaceService } from './workspace.service';
import { PublicContentService } from './public-content.service';

class FeedQuery {
  @IsOptional() @IsString() @MaxLength(255) search?: string;
  @IsOptional() @IsString() @MaxLength(80) cursor?: string;
}

class UpdateProfileDto {
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @MaxLength(20)
  @Matches(/^\+?(?=[\d ().-]*\d)[\d ().-]+$/)
  phone!: string | null;
}

@Controller()
export class SystemController {
  constructor(private readonly workspace: WorkspaceService, private readonly content: PublicContentService, private readonly auth: AuthService) {}
  @Get('system/workspace') @UseGuards(SessionGuard)
  read(@Req() request: AuthRequest, @Query('includeAccounts') includeAccounts?: string) {
    return this.workspace.read(request.principal, includeAccounts !== 'false');
  }
  @Get('system/officer/statistics') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  officerStatistics(@Req() request: AuthRequest) {
    return this.workspace.officerStatistics(request.principal);
  }
  @Get('system/officer/assignments') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  officerAssignments(@Req() request: AuthRequest) {
    return this.workspace.officerAssignments(request.principal);
  }
  @Get('system/my-assignments') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  personalAssignments(@Req() request: AuthRequest) {
    return this.workspace.personalAssignments(request.principal);
  }
  @Get('system/officer/activities') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  officerActivities(@Req() request: AuthRequest, @Query('activity', new ParseIntPipe({ optional: true })) activityId?: number) {
    const { role } = request.principal;
    if (role !== 'can_bo_khoa' && role !== 'can_bo_chuc_nang') throw new ForbiddenException();
    return this.content.officerActivities(request.principal.id, activityId);
  }
  @Patch('users/me') @UseGuards(SessionGuard)
  updateProfile(@Req() request: AuthRequest, @Body() body: UpdateProfileDto) {
    this.auth.assertOrigin(request);
    return this.workspace.updatePhone(request.principal, body.phone);
  }
  @Get('notifications') @UseGuards(SessionGuard)
  notifications(@Req() request: AuthRequest) { return this.workspace.notifications(request.principal.id); }
  @Post('notifications/read-all') @UseGuards(SessionGuard)
  markNotificationsRead(@Req() request: AuthRequest) {
    this.auth.assertOrigin(request);
    return this.workspace.markNotificationsRead(request.principal);
  }
  @Post('notifications/:id/read') @UseGuards(SessionGuard)
  markNotificationRead(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    if (!Number.isSafeInteger(id) || id < 1 || id > 4294967295) throw new BadRequestException();
    return this.workspace.markNotificationsRead(request.principal, id);
  }
  @Get('posts/public')
  feed(@Query() query: FeedQuery) { return this.content.feed(query.search, query.cursor); }
  @Get('activities')
  activities() { return this.content.activities(); }
}
