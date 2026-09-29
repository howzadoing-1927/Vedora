import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export function tutorKillSwitchOn(): boolean {
  return process.env.TUTOR_ENABLED === 'true';
}

/** Copied from teacher-classroom gradeLevelToNumber. CLASS_8 → 8. */
export function gradeLevelToNumber(gradeLevel: string | null | undefined): number | null {
  if (!gradeLevel) return null;
  const match = String(gradeLevel).match(/CLASS_(\d+)/);
  return match ? Number(match[1]) : null;
}

@Injectable()
export class TutorAccessService {
  private readonly logger = new Logger(TutorAccessService.name);

  constructor(private readonly prisma: PrismaService) {}

  assertKillSwitch(): void {
    if (!tutorKillSwitchOn()) this.deny();
  }

  async loadStudent(userId: string): Promise<{ id: string; tenantId: string | null }> {
    this.assertKillSwitch();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, tenantId: true, deletedAt: true },
    });
    if (!user || user.role !== 'STUDENT' || user.deletedAt) this.deny();
    return { id: user.id, tenantId: user.tenantId };
  }

  /**
   * Enabled only when the kill switch is on and an enabled TutorAccess row
   * matches the student, their tenant, or this class, with the text channel.
   */
  async assertEnabled(
    user: { id: string; tenantId: string | null },
    classId: string,
  ): Promise<void> {
    this.assertKillSwitch();
    const or: Array<{ scopeType: string; scopeId: string }> = [
      { scopeType: 'STUDENT', scopeId: user.id },
      { scopeType: 'CLASS', scopeId: classId },
    ];
    if (user.tenantId) or.push({ scopeType: 'TENANT', scopeId: user.tenantId });
    const rows = await this.prisma.tutorAccess.findMany({
      where: { enabled: true, OR: or },
      select: { channels: true, enabled: true },
    });
    const allowed = rows.some((row) => row.enabled && (row.channels ?? []).includes('text'));
    if (!allowed) this.deny();
  }

  private deny(): never {
    this.logger.warn(JSON.stringify({ event: 'tutor.error', code: 'not_found' }));
    throw new NotFoundException();
  }
}
