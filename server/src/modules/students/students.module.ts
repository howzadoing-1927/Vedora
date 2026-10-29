import { Module } from '@nestjs/common';
import { StudentDataAccessGuard } from '../../common/guards/student-data-access.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';
import { MasteryModule } from '../mastery/mastery.module';
import { RecommendationsModule } from '../recommendations/recommendations.module';
import { KbModule } from '../kb/kb.module';
import { PracticeModule } from '../practice/practice.module';
import { PyqModule } from '../pyq/pyq.module';

@Module({
  imports: [MasteryModule, RecommendationsModule, KbModule, PracticeModule, PyqModule],
  controllers: [StudentsController],
  providers: [StudentsService, StudentDataAccessGuard, AdminGuard],
  exports: [StudentsService],
})
export class StudentsModule {}
