import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** Applied after verified JWT authentication; users behind one NAT have separate budgets. */
@Injectable()
export class AiThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return `ai:${req.user?.id ?? req.ip ?? 'anonymous'}`;
  }
}
