import { Module } from '@nestjs/common';
import { AssignmentGradingModule } from '../assignment-grading/assignment-grading.module';
import { PyqDbProvider } from './pyq-db.provider';
import { PyqGradingService } from './pyq-grading.service';
import { PyqRepository } from './pyq.repository';

@Module({
  imports: [AssignmentGradingModule],
  providers: [PyqDbProvider, PyqRepository, PyqGradingService],
  exports: [PyqRepository, PyqGradingService],
})
export class PyqModule {}
