import { Controller, DefaultValuePipe, Get, Header, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthRequest, SessionGuard } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { RegistrationsService } from './registrations.service';

@Controller('activities')
export class RegistrationsController {
  constructor(private readonly registrations: RegistrationsService, private readonly auth: AuthService) {}

  @Get(':id/registrations') @UseGuards(SessionGuard) @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number) {
    return this.registrations.list(request.principal, id, page);
  }

  @Post(':id/unregister') @UseGuards(SessionGuard)
  unregister(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.registrations.unregister(request.principal, id);
  }

  @Post(':id/register') @UseGuards(SessionGuard)
  register(@Req() request: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    this.auth.assertOrigin(request);
    return this.registrations.register(request.principal, id);
  }
}
