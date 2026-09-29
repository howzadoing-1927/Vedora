import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TutorAccessService } from './tutor-access.service';
import {
  CreateTutorSessionDto,
  EndTutorSessionDto,
  EligibilityQueryDto,
  TutorActionBodyDto,
  parseTutorAction,
} from './tutor.dto';
import { TutorService } from './tutor.service';

@UseGuards(JwtAuthGuard)
@Controller('tutor')
export class TutorController {
  constructor(
    private readonly tutor: TutorService,
    private readonly access: TutorAccessService,
  ) {}

  @Get('eligibility')
  eligibility(@CurrentUser('id') userId: string, @Query() query: EligibilityQueryDto) {
    this.access.assertKillSwitch();
    return this.tutor.listEligibility(userId, query.submissionId, query.style ?? 'en');
  }

  @Post('sessions')
  create(@CurrentUser('id') userId: string, @Body() body: CreateTutorSessionDto) {
    this.access.assertKillSwitch();
    return this.tutor.createSession(userId, body);
  }

  @Post('sessions/:id/actions')
  act(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: TutorActionBodyDto,
  ) {
    this.access.assertKillSwitch();
    return this.tutor.applyAction(userId, id, parseTutorAction(body.action), body.expectedVersion);
  }

  @Get('sessions/:id')
  get(@CurrentUser('id') userId: string, @Param('id') id: string) {
    this.access.assertKillSwitch();
    return this.tutor.getSession(userId, id);
  }

  @Post('sessions/:id/end')
  end(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: EndTutorSessionDto,
  ) {
    this.access.assertKillSwitch();
    return this.tutor.endSession(userId, id, body.reason);
  }
}
