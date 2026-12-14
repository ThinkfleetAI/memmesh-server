import { ApFlagId } from '@activepieces/shared';
import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

import { flagsHooks } from '@/hooks/flags-hooks';

/**
 * Frontend gate that mirrors the backend's `requireSuperAdmin`
 * preHandler. Non-super-admin users hitting a guarded route get
 * bounced to /404. The backend rejects them regardless — this just
 * makes the UX less confusing than a 403 toast.
 */
export const SuperAdminGuard = ({ children }: { children: ReactNode }) => {
  const { data: isSuperAdmin } = flagsHooks.useFlag<boolean>(
    ApFlagId.IS_SUPER_ADMIN,
  );
  if (isSuperAdmin === null || isSuperAdmin === undefined) return null;
  if (!isSuperAdmin) return <Navigate replace to="/404" />;
  return children;
};
