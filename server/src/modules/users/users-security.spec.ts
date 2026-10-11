import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('profile privilege boundaries', () => {
  let repo: any;
  let service: UsersService;
  beforeEach(() => {
    repo = { findById: jest.fn().mockResolvedValue({ id: 'alice', role: 'STUDENT', email: 'alice@example.test' }), update: jest.fn(), findByEmail: jest.fn() };
    service = new UsersService(repo, {} as any, {} as any);
    jest.spyOn(service, 'findOne').mockResolvedValue({ id: 'alice' } as any);
  });
  it('rejects changing to an allowlisted email without modifying the account', async () => {
    await expect(service.updateProfile('alice', { email: 'ops@example.test' })).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('rejects self-service role escalation', async () => {
    await expect(service.updateProfile('alice', { role: 'TEACHER' })).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.update).not.toHaveBeenCalled();
  });
  it('still permits changing a display name', async () => {
    await service.updateProfile('alice', { name: ' Alice ' });
    expect(repo.update).toHaveBeenCalledWith('alice', { name: 'Alice' });
  });
});
