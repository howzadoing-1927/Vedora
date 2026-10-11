import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { AiThrottlerGuard } from '../../common/guards/ai-throttler.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DoubtsService } from './doubts.service';

@SkipThrottle({ auth: true })
@Throttle({ default: { ttl: 60_000, limit: 30 } })
@UseGuards(JwtAuthGuard, AiThrottlerGuard)
@Controller('doubts')
export class DoubtsController {
  constructor(private readonly doubts: DoubtsService) {}

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.doubts.listThreads(userId);
  }

  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body()
    body: {
      question: string;
      conceptId?: string;
      doubtType?: string;
      language?: string;
      urgency?: string;
    },
  ) {
    return this.doubts.createThread({ userId, ...body });
  }

  @Post(':threadId/messages')
  addMessage(
    @CurrentUser('id') userId: string,
    @Param('threadId') threadId: string,
    @Body() body: { content: string; role?: 'student' | 'tutor' },
  ) {
    return this.doubts.addFollowUp(threadId, userId, body.content, body.role ?? 'student');
  }

  @Patch(':threadId/resolve')
  resolve(@CurrentUser('id') userId: string, @Param('threadId') threadId: string) {
    return this.doubts.resolveThread(threadId, userId);
  }
}
