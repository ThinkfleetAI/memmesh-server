import { ApFlagId } from '@activepieces/shared';
import { useSuspenseQuery } from '@tanstack/react-query';

import fullLogoUrl from '../assets/img/custom/logo-full.png';
import favIconUrl from '../assets/img/custom/favicon.png';
import logoIconUrl from '../assets/img/custom/logo-icon.png';
// edition feature dir stripped; default to no edition manifest.
const editionQueries = {
  useCurrent: (): { data: null | {
    branding: {
      productName?: string;
      logoLightUrl?: string;
      logoDarkUrl?: string;
      faviconUrl?: string;
      primaryColor?: string;
      accentColor?: string;
    };
  } } => ({ data: null }),
};
import { flagsApi, FlagsMap } from '../lib/flags-api';

type WebsiteBrand = {
  websiteName: string;
  logos: {
    fullLogoUrl: string;
    favIconUrl: string;
    logoIconUrl: string;
  };
  colors: {
    primary: {
      default: string;
      dark: string;
      light: string;
    };
  };
};

const DEFAULT_BRANDING: WebsiteBrand = {
  websiteName: 'ThinkFleet',
  logos: {
    fullLogoUrl,
    favIconUrl,
    logoIconUrl,
  },
  colors: {
    primary: {
      default: '#3875c8',
      dark: '#2d5fa3',
      light: '#e0ebf7',
    },
  },
};

const queryKey = ['flags'];
export const flagsHooks = {
  queryKey,
  useFlags: () => {
    return useSuspenseQuery<FlagsMap, Error>({
      queryKey,
      queryFn: flagsApi.getAll,
      staleTime: Infinity,
    });
  },
  useWebsiteBranding: () => {
    const { data: theme } = flagsHooks.useFlag<WebsiteBrand>(ApFlagId.THEME);
    const { data: edition } = editionQueries.useCurrent();
    const base = theme ?? DEFAULT_BRANDING;
    if (!edition) return base;
    const b = edition.branding;
    return {
      ...base,
      websiteName: b.productName ?? base.websiteName,
      logos: {
        fullLogoUrl: b.logoLightUrl ?? base.logos.fullLogoUrl,
        favIconUrl: b.faviconUrl ?? base.logos.favIconUrl,
        logoIconUrl: b.logoDarkUrl ?? b.logoLightUrl ?? base.logos.logoIconUrl,
      },
      colors: b.primaryColor
        ? {
            primary: {
              default: b.primaryColor,
              dark: b.primaryColor,
              light: b.accentColor ?? base.colors.primary.light,
            },
          }
        : base.colors,
    };
  },
  useFlag: <T>(flagId: ApFlagId) => {
    const data = useSuspenseQuery<FlagsMap, Error>({
      queryKey: ['flags'],
      queryFn: flagsApi.getAll,
      staleTime: Infinity,
    }).data?.[flagId] as T | null;
    return {
      data,
    };
  },
};
