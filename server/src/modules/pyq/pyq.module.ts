import { Module } from '@nestjs/common';
import { AssignmentGradingModule } from '../assignment-grading/assignment-grading.module';
import { PyqDbProvider } from './pyq-db.provider';
import { PyqDemoService } from './pyq-demo.service';
import { PyqGradingService } from './pyq-grading.service';
import { PyqRepository } from './pyq.repository';

@Module({
  imports: [AssignmentGradingModule],
  providers: [PyqDbProvider, PyqRepository, PyqGradingService, PyqDemoService],
  exports: [PyqRepository, PyqGradingService, PyqDemoService],
})
export class PyqModule {}
