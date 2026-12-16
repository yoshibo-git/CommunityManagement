import { Module } from '@nestjs/common';
import { AppController } from './app/app.controller';
import { PrismaService } from './prisma/prisma.service';
import { AuthController, SessionGuard } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { SystemController } from './modules/system/system.controller';
import { WorkspaceService } from './modules/system/workspace.service';
import { PublicContentService } from './modules/system/public-content.service';
import { ActivitiesController } from './modules/activities/activities.controller';
import { ActivitiesService } from './modules/activities/activities.service';
import { AccountsController } from './modules/users/accounts.controller';
import { AccountsService } from './modules/users/accounts.service';
import { RegistrationsController } from './modules/registrations/registrations.controller';
import { RegistrationsService } from './modules/registrations/registrations.service';
import { AttendanceController } from './modules/attendance/attendance.controller';
import { AttendanceService } from './modules/attendance/attendance.service';
import { ProposalsController } from './modules/proposals/proposals.controller';
import { ProposalsService } from './modules/proposals/proposals.service';
import { EvidenceController } from './modules/evidence/evidence.controller';
import { EvidenceService } from './modules/evidence/evidence.service';

@Module({
  imports: [],
  controllers: [AppController, AuthController, SystemController, ActivitiesController, AccountsController, RegistrationsController, AttendanceController, ProposalsController, EvidenceController],
  providers: [PrismaService, AuthService, SessionGuard, WorkspaceService, PublicContentService, ActivitiesService, AccountsService, RegistrationsService, AttendanceService, ProposalsService, EvidenceService],
})
export class AppModule {}
