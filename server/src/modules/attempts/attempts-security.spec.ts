import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AttemptsController } from './attempts.controller';
import { AttemptsRepository } from './attempts.repository';

describe('attempt relationship ownership', () => {
  it('rejects a choice from another problem', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = { problem: { findUniqueOrThrow: jest.fn().mockResolvedValue({ answer: '1' }) }, problemChoice: { findFirst } };
    await expect(new AttemptsRepository(prisma as any, {} as any).create('alice', { problemId: 'p1', choiceId: 'p2-choice' })).rejects.toBeInstanceOf(BadRequestException);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'p2-choice', step: { problemId: 'p1' } } }));
  });
  it('rejects client-supplied correctness without calling the service', () => {
    const service = { create: jest.fn() };
    const controller = new AttemptsController(service as any, {} as any, {} as any);
    expect(() => controller.create('alice', { isCorrectOverride: true })).toThrow(BadRequestException);
    expect(service.create).not.toHaveBeenCalled();
  });
  it.each([
    ['studySessionId', 'studySession'], ['assessmentSessionId', 'assessmentSession'],
    ['mockExamResultId', 'mockExamResult'], ['assessmentQuestionId', 'assessmentQuestion'],
  ])('rejects another student relationship through %s', async (field, model) => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = { [model]: { findFirst }, problem: { findUniqueOrThrow: jest.fn() } };
    await expect(new AttemptsRepository(prisma as any, {} as any).create('alice', { [field]: 'bob-record' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.problem.findUniqueOrThrow).not.toHaveBeenCalled();
  });
});
