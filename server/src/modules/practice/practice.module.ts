import { Module } from '@nestjs/common';
import { KbModule } from '../kb/kb.module';
import { PhysicsPracticeRepository } from './physics-practice.repository';

@Module({
  imports: [KbModule],
  providers: [PhysicsPracticeRepository],
  exports: [PhysicsPracticeRepository],
})
export class PracticeModule {}
