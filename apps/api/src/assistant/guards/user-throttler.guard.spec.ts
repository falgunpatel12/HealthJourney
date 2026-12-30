import { UserThrottlerGuard } from './user-throttler.guard';

describe('UserThrottlerGuard', () => {
  it('tracks authenticated requests by userId before IP fallback', async () => {
    const guard = Object.create(
      UserThrottlerGuard.prototype,
    ) as UserThrottlerGuard & {
      getTracker(req: Record<string, any>): Promise<string>;
    };

    await expect(
      guard.getTracker({ user: { userId: 'user-abc' }, ip: '10.0.0.1' }),
    ).resolves.toBe('user-abc');

    await expect(guard.getTracker({ ip: '10.0.0.2' })).resolves.toBe(
      '10.0.0.2',
    );

    await expect(guard.getTracker({})).resolves.toBe('anonymous');
  });
});
