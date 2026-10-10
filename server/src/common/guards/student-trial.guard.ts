import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  describeStudentAccess,
  isStudentWriteAllowed,
  STUDENT_READ_ONLY_MESSAGE,
} from '../../modules/access/student-access';

function requestPath(req: { originalUrl?: string; url?: string; path?: string }): string {
  const raw = req.originalUrl || req.url || req.path || '';
  return String(raw).split('?')[0];
}

function decodeSub(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(json) as { sub?: unknown };
    return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

function userIdFrom(req: {
  user?: { id?: string };
  headers?: Record<string, string | string[] | undefined>;
}): string | null {
  if (req.user?.id) return req.user.id;
  const header = req.headers?.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (!value?.startsWith('Bearer ')) return null;
  return decodeSub(value.slice(7));
}

@Injectable()
export class StudentTrialGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const method = String(req.method || 'GET').toUpperCase();
    const path = requestPath(req);
    if (isStudentWriteAllowed(method, path)) return true;

    const userId = userIdFrom(req);
    if (!userId) return true;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, complimentaryAccess: true, trialEndsAt: true },
    });
    if (!user) return true;

    if (describeStudentAccess(user).status === 'read_only') {
      throw new ForbiddenException(STUDENT_READ_ONLY_MESSAGE);
    }
    return true;
  }
}
