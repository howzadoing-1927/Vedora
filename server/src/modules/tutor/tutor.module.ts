import { Module } from '@nestjs/common';
import { ExactAnswerChecker } from './answer-check/exact-answer-checker';
import { FixtureRungContentProvider } from './content/fixture-rung-content.provider';
import { TutorPolicyEngine } from './policy/tutor-policy.engine';
import { TutorAccessService } from './tutor-access.service';
import { TutorController } from './tutor.controller';
import { TutorService } from './tutor.service';

@Module({
  controllers: [TutorController],
  providers: [
    TutorService,
    TutorAccessService,
    TutorPolicyEngine,
    ExactAnswerChecker,
    {
      provide: FixtureRungContentProvider,
      useFactory: () => new FixtureRungContentProvider({ allowFallback: false }),
    },
  ],
})
export class TutorModule {}
