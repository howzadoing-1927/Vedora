import { validate } from 'class-validator';
import { CompleteOnboardingDto } from './complete-onboarding.dto';

const pipeOptions = { whitelist: true, forbidNonWhitelisted: true };

describe('CompleteOnboardingDto', () => {
  it('accepts a Class 12 student profile', async () => {
    const dto = Object.assign(new CompleteOnboardingDto(), {
      name: 'Ada',
      role: 'STUDENT',
      gradeLevel: 'CLASS_12',
      schoolName: 'DPS RK Puram',
      stream: 'PCM',
      promoCode: 'WELCOME',
    });
    expect(await validate(dto, pipeOptions)).toHaveLength(0);
  });

  it('accepts a Class 10 student without stream', async () => {
    const dto = Object.assign(new CompleteOnboardingDto(), {
      name: 'Ada',
      role: 'STUDENT',
      gradeLevel: 'CLASS_10',
      schoolName: 'KV',
    });
    expect(await validate(dto, pipeOptions)).toHaveLength(0);
  });

  it('rejects an unknown stream', async () => {
    const dto = Object.assign(new CompleteOnboardingDto(), {
      name: 'Ada',
      role: 'STUDENT',
      gradeLevel: 'CLASS_12',
      schoolName: 'DPS',
      stream: 'BIOTECH',
    });
    expect(await validate(dto, pipeOptions)).not.toHaveLength(0);
  });
});
