import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

interface AuthenticatedRequest {
  user?: {
    userId?: string;
  };
  ip?: string;
}

/**
 * Per-user rate limiter tracking req.user.userId (falls back to IP if unauthenticated).
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const authReq = req as AuthenticatedRequest;
    return authReq.user?.userId || authReq.ip || 'anonymous';
  }
}
