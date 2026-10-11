import { Module } from '@nestjs/common';
import { StudentDataAccessGuard } from '../../common/guards/student-data-access.guard';
import { EvidenceService } from './evidence.service';
import { EvidenceController } from './evidence.controller';

@Module({
  controllers: [EvidenceController],
  providers: [EvidenceService, StudentDataAccessGuard],
  exports: [EvidenceService],
})
export class EvidenceModule {}
