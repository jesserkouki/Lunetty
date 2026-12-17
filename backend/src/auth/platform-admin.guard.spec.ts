import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { RolePlateforme } from '@prisma/client';
import { PlatformAdminGuard } from './platform-admin.guard';

function contextFor(role: RolePlateforme): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user: { role } }),
    }),
  } as unknown as ExecutionContext;
}

describe('PlatformAdminGuard', () => {
  const guard = new PlatformAdminGuard();

  it.each([RolePlateforme.ADMIN, RolePlateforme.SUPER_ADMIN])(
    'allows %s',
    (role) => {
      expect(guard.canActivate(contextFor(role))).toBe(true);
    },
  );

  it('rejects non-admin accounts', () => {
    expect(() =>
      guard.canActivate(contextFor(RolePlateforme.CLIENT)),
    ).toThrow(ForbiddenException);
  });
});
