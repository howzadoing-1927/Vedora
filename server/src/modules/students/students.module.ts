import { Module } from '@nestjs/common';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';
import { MasteryModule } from '../mastery/mastery.module';
import { RecommendationsModule } from '../recommendations/recommendations.module';
import { KbModule } from '../kb/kb.module';
import { PyqModule } from '../pyq/pyq.module';

@Module({
  imports: [MasteryModule, RecommendationsModule, KbModule, PyqModule],
  controllers: [StudentsController],
  providers: [StudentsService],
  exports: [StudentsService],
})
export class StudentsModule {}
