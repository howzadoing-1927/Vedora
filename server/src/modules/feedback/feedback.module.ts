import { Module } from '@nestjs/common';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';
import { TeacherOverrideService } from './teacher-override.service';
import { StudentDataAccessGuard } from '../../common/guards/student-data-access.guard';

@Module({
  controllers: [FeedbackController],
  providers: [FeedbackService, TeacherOverrideService, StudentDataAccessGuard],
  exports: [FeedbackService, TeacherOverrideService],
})
export class FeedbackModule {}
