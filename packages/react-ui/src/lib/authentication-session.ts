import {
  AuthenticationResponse,
  isNil,
  UserPrincipal,
} from '@activepieces/shared';
import dayjs from 'dayjs';
import { jwtDecode } from 'jwt-decode';

import { api } from './api';
import { ApStorage } from './ap-browser-storage';
import { authenticationApi } from './authentication-api';

const OIDC_LOGOUT_ATTEMPTED_KEY = 'oidc_logout_attempted';
const tokenKey = 'token';
const projectIdKey = 'projectId';
export const authenticationSession = {
  setProjectId(projectId: string) {
    ApStorage.getInstance().setItem(projectIdKey, projectId);
  },
  saveResponse(response: AuthenticationResponse, isEmbedding: boolean) {
    if (isEmbedding) {
      ApStorage.setInstanceToSessionStorage();
    }
    ApStorage.getInstance().setItem(tokenKey, response.token);
    ApStorage.getInstance().setItem(projectIdKey, response.projectId);
    window.dispatchEvent(new Event('storage'));
  },
  isJwtExpired(token: string): boolean {
    if (!token) {
      return true;
    }
    try {
      const decoded = jwtDecode(token);
      if (decoded && decoded.exp && dayjs().isAfter(dayjs.unix(decoded.exp))) {
        return true;
      }
      return false;
    } catch (e) {
      return true;
    }
  },
  getToken(): string | null {
    return ApStorage.getInstance().getItem(tokenKey) ?? null;
  },

  getProjectId(): string | null {
    const token = this.getToken();
    if (isNil(token)) {
      return null;
    }
    const projectId = ApStorage.getInstance().getItem(projectIdKey);
    if (!isNil(projectId)) {
      return projectId;
    }
    const decodedJwt = getDecodedJwt(token);
    if ('projectId' in decodedJwt && typeof decodedJwt.projectId === 'string') {
      return decodedJwt.projectId;
    }
    return null;
  },
  getCurrentUserId(): string | null {
    const token = this.getToken();
    if (isNil(token)) {
      return null;
    }
    const decodedJwt = getDecodedJwt(token);
    return decodedJwt.id;
  },
  appendProjectRoutePrefix(path: string): string {
    const projectId = this.getProjectId();

    if (isNil(projectId)) {
      return path;
    }
    return `/projects/${projectId}${path.startsWith('/') ? path : `/${path}`}`;
  },
  getPlatformId(): string | null {
    const token = this.getToken();
    if (isNil(token)) {
      return null;
    }
    const decodedJwt = getDecodedJwt(token);
    return decodedJwt.platform.id;
  },
  async switchToPlatform(platformId: string) {
    if (authenticationSession.getPlatformId() === platformId) {
      return;
    }
    const result = await authenticationApi.switchPlatform({
      platformId,
    });
    ApStorage.getInstance().setItem(tokenKey, result.token);
    ApStorage.getInstance().setItem(projectIdKey, result.projectId);
    window.location.href = '/';
  },
  switchToProject(projectId: string) {
    if (authenticationSession.getProjectId() === projectId) {
      return;
    }
    ApStorage.getInstance().setItem(projectIdKey, projectId);
    window.dispatchEvent(new Event('storage'));
  },
  isLoggedIn(): boolean {
    const token = this.getToken();
    if (isNil(token)) {
      return false;
    }
    return !this.isJwtExpired(token);
  },
  /**
   * Cross-app SSO hydration.
   *
   * When a user signs in on one .thinkfleet.ai frontend, the backend sets an
   * HttpOnly cookie scoped to the parent domain. Sibling apps that boot with
   * no localStorage token call this method to exchange the cookie for a full
   * AuthenticationResponse, which then populates localStorage like a normal
   * sign-in. Returns true on success, false if no valid cookie session.
   */
  async hydrateFromCookie(): Promise<boolean> {
    try {
      const response = await api.get<AuthenticationResponse>('/v1/authn/session');
      if (!response?.token) return false;
      this.saveResponse(response, false);
      return true;
    } catch {
      return false;
    }
  },
  clearSession() {
    ApStorage.getInstance().removeItem(projectIdKey);
    ApStorage.getInstance().removeItem(tokenKey);
  },
  async logOut() {
    this.clearSession();
    try {
      const { logoutUrl } = await authenticationApi.getFederatedAuthLogoutUrl();
      if (logoutUrl) {
        // Mark that we're doing OIDC logout so sign-in page doesn't auto-redirect
        sessionStorage.setItem(OIDC_LOGOUT_ATTEMPTED_KEY, 'true');
        window.location.href = logoutUrl;
        return;
      }
    } catch {
      // OIDC not configured, fall through to local redirect
    }
    window.location.href = '/sign-in';
  },
};

function getDecodedJwt(token: string): UserPrincipal {
  return jwtDecode<UserPrincipal>(token);
}
