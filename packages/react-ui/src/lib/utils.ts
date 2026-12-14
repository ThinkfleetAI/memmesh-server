import { LocalesEnum, Permission } from '@activepieces/shared';
import { AxiosError } from 'axios';
import { clsx, type ClassValue } from 'clsx';
import dayjs from 'dayjs';
import i18next, { t } from 'i18next';
import JSZip from 'jszip';
import { useEffect, useRef, useState, RefObject } from 'react';
import { twMerge } from 'tailwind-merge';
import { useDebouncedCallback } from 'use-debounce';

import { authenticationSession } from './authentication-session';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const GAP_SIZE_FOR_STEP_SETTINGS = 'gap-3';
const emailRegex =
  /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

export const formatUtils = {
  emailRegex,
  convertEnumToHumanReadable(str: string) {
    const words = str.split(/[_.]/);
    return words
      .map(
        (word) =>
          word.charAt(0).toUpperCase() + word.slice(1).toLocaleLowerCase(),
      )
      .join(' ');
  },
  convertEnumToReadable(value: string): string {
    return (
      value.charAt(0).toUpperCase() +
      value.slice(1).toLowerCase().replace(/_/g, ' ')
    );
  },
  formatNumber(number: number) {
    return new Intl.NumberFormat(i18next.language).format(number);
  },
  formatDateOnlyOrFail(date: Date, fallback: string) {
    try {
      return this.formatDateOnly(date);
    } catch (error) {
      return fallback;
    }
  },
  formatDateOnly(date: Date) {
    return Intl.DateTimeFormat(i18next.language, {
      month: 'numeric',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  },
  formatDateWithTime(date: Date, hideCurrentYear: boolean) {
    const now = dayjs();
    const inputDate = dayjs(date);
    const isToday = inputDate.isSame(now, 'day');
    const isYesterday = inputDate.isSame(now.subtract(1, 'day'), 'day');
    const isSameYear = inputDate.isSame(now, 'year');

    const timeFormat = new Intl.DateTimeFormat(i18next.language, {
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    });

    if (isToday) {
      return `${t('Today')}, ${timeFormat.format(date)}`;
    } else if (isYesterday) {
      return `${t('Yesterday')}, ${timeFormat.format(date)}`;
    }

    if (isSameYear && !hideCurrentYear) {
      return Intl.DateTimeFormat(i18next.language, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        hour12: true,
      }).format(date);
    }

    return Intl.DateTimeFormat(i18next.language, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: true,
    }).format(date);
  },
  formatDate(date: Date) {
    const now = dayjs();
    const inputDate = dayjs(date);
    const isToday = inputDate.isSame(now, 'day');
    const isYesterday = inputDate.isSame(now.subtract(1, 'day'), 'day');
    const isSameYear = inputDate.isSame(now, 'year');

    if (isToday) {
      return t('Today');
    }

    if (isYesterday) {
      return t('Yesterday');
    }

    if (isSameYear) {
      return Intl.DateTimeFormat(i18next.language, {
        month: 'short',
        day: 'numeric',
      }).format(date);
    }

    return Intl.DateTimeFormat(i18next.language, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  },
  formatToHoursAndMinutes(minutes: number) {
    if (minutes < 60) {
      return `${formatUtils.formatNumber(minutes)} mins`;
    }
    const hours = Math.floor(minutes / 60);
    return `${formatUtils.formatNumber(hours)} hours`;
  },
  formatDateToAgo(date: Date) {
    const now = dayjs();
    const inputDate = dayjs(date);
    const diffInSeconds = now.diff(inputDate, 'second');
    const diffInMinutes = now.diff(inputDate, 'minute');
    const diffInHours = now.diff(inputDate, 'hour');
    const diffInDays = now.diff(inputDate, 'day');

    if (diffInSeconds < 60) {
      return `${diffInSeconds}s ago`;
    }
    if (diffInMinutes < 60) {
      return `${diffInMinutes}m ago`;
    }
    if (diffInHours < 24) {
      return `${diffInHours}h ago`;
    }
    if (diffInDays < 30) {
      return `${diffInDays}d ago`;
    }
    return inputDate.format('MMM D, YYYY');
  },
  formatDuration(durationMs: number | undefined, short?: boolean): string {
    if (durationMs === undefined) {
      return '-';
    }
    if (durationMs < 1000) {
      const durationMsFormatted = Math.floor(durationMs);
      return short
        ? `${durationMsFormatted} ms`
        : `${durationMsFormatted} milliseconds`;
    }
    const seconds = Math.floor(durationMs / 1000);
    const minutes = Math.floor(seconds / 60);

    if (seconds < 60) {
      return short ? `${seconds} s` : `${seconds} seconds`;
    }

    if (minutes > 0) {
      const remainingSeconds = seconds % 60;
      return short
        ? `${minutes} min ${
            remainingSeconds > 0 ? `${remainingSeconds} s` : ''
          }`
        : `${minutes} minutes${
            remainingSeconds > 0 ? ` ${remainingSeconds} seconds` : ''
          }`;
    }
    return short ? `${seconds} s` : `${seconds} seconds`;
  },
  urlIsNotLocalhostOrIp(url: string): boolean {
    const parsed = new URL(url);
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1'
    ) {
      return false;
    }
    const ipv4Regex = /^(?:\d{1,3}\.){3}\d{1,3}$/;
    if (ipv4Regex.test(parsed.hostname)) {
      return false;
    }
    return parsed.protocol === 'https:';
  },
};

export const validationUtils = {
  isValidationError: (
    error: unknown,
  ): error is AxiosError<{ code?: string; params?: { message?: string } }> => {
    console.error('isValidationError', error);
    return (
      error instanceof AxiosError &&
      error.response?.status === 409 &&
      error.response?.data?.code === 'VALIDATION'
    );
  },
};

export function useForwardedRef<T>(ref: React.ForwardedRef<T>) {
  const innerRef = useRef<T>(null);

  useEffect(() => {
    if (!ref) return;
    if (typeof ref === 'function') {
      ref(innerRef.current);
    } else {
      ref.current = innerRef.current;
    }
  });

  return innerRef;
}

export const localesMap = {
  [LocalesEnum.CHINESE_SIMPLIFIED]: '简体中文',
  [LocalesEnum.GERMAN]: 'Deutsch',
  [LocalesEnum.ENGLISH]: 'English',
  [LocalesEnum.SPANISH]: 'Español',
  [LocalesEnum.FRENCH]: 'Français',
  [LocalesEnum.JAPANESE]: '日本語',
  [LocalesEnum.DUTCH]: 'Nederlands',
  [LocalesEnum.PORTUGUESE]: 'Português',
  [LocalesEnum.CHINESE_TRADITIONAL]: '繁體中文',
};

export const useElementSize = (ref: RefObject<HTMLElement>) => {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const debouncedSetSize = useDebouncedCallback(setSize, 150);
  useEffect(() => {
    const handleResize = (entries: ResizeObserverEntry[]) => {
      if (entries[0]) {
        const { width, height } = entries[0].contentRect;
        debouncedSetSize({ width, height });
      }
    };

    const resizeObserver = new ResizeObserver(handleResize);

    if (ref.current) {
      resizeObserver.observe(ref.current);
    }

    return () => {
      resizeObserver.disconnect();
    };
  }, [debouncedSetSize, ref]);

  return size;
};

export const isStepFileUrl = (json: unknown): json is string => {
  return (
    Boolean(json) &&
    typeof json === 'string' &&
    (json.includes('/api/v1/step-files/') || json.includes('file://'))
  );
};

export const useTimeAgo = (date: Date) => {
  const [timeAgo, setTimeAgo] = useState(() =>
    formatUtils.formatDateToAgo(date),
  );

  useEffect(() => {
    const updateInterval = () => {
      const now = dayjs();
      const inputDate = dayjs(date);
      const diffInSeconds = now.diff(inputDate, 'second');

      // Update every second if less than a minute
      // Update every minute if less than an hour
      // Update every hour if less than a day
      // Update every day if more than a day
      if (diffInSeconds < 60) return 1000;
      if (diffInSeconds < 3600) return 60000;
      if (diffInSeconds < 86400) return 3600000;
      return 86400000;
    };

    const intervalId = setInterval(() => {
      setTimeAgo(formatUtils.formatDateToAgo(date));
    }, updateInterval());

    return () => clearInterval(intervalId);
  }, [date]);

  return timeAgo;
};

export const determineDefaultRoute = (
  _checkAccess: (permission: Permission) => boolean,
) => {
  // The unified Memory dashboard is the home page. Every logged-in user
  // with project access lands here; section pages (Memories, Graph,
  // Behavior, Predictions, …) hang off the main sidebar's Memory group.
  return authenticationSession.appendProjectRoutePrefix('/memory');
};
export const NEW_FLOW_QUERY_PARAM = 'newFlow';
export const NEW_TABLE_QUERY_PARAM = 'newTable';
export const parentWindow: Window = window.opener ?? window.parent;
export const cleanLeadingSlash = (url: string) => {
  return url.startsWith('/') ? url.slice(1) : url;
};

export const cleanTrailingSlash = (url: string) => {
  return url.endsWith('/') ? url.slice(0, -1) : url;
};
export const combinePaths = ({
  firstPath,
  secondPath,
}: {
  firstPath: string;
  secondPath: string;
}) => {
  const cleanedFirstPath = cleanTrailingSlash(firstPath);
  const cleanedSecondPath = cleanLeadingSlash(secondPath);
  return `${cleanedFirstPath}/${cleanedSecondPath}`;
};

const getBlobType = (extension: 'json' | 'txt' | 'csv') => {
  switch (extension) {
    case 'csv':
      return 'text/csv';
    case 'json':
      return 'application/json';
    case 'txt':
      return 'text/plain';
    default:
      return `text/plain`;
  }
};

type downloadFileProps =
  | {
      obj: string;
      fileName: string;
      extension: 'json' | 'txt' | 'csv';
    }
  | {
      obj: JSZip;
      fileName: string;
      extension: 'zip';
    };
export const downloadFile = async ({
  obj,
  fileName,
  extension,
}: downloadFileProps) => {
  const blob =
    extension === 'zip'
      ? await obj.generateAsync({ type: 'blob' })
      : //utf-8 with bom
        new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), obj], {
          type: getBlobType(extension),
        });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.${extension}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const wait = (ms: number) => {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

export const scrollToElementAndClickIt = (elementId: string) => {
  const element = document.getElementById(elementId);
  element?.scrollIntoView({
    behavior: 'instant',
    block: 'start',
  });
  element?.click();
};

export const routesThatRequireProjectId = {
  runs: '/runs',
  singleRun: '/runs/:runId',
  flows: '/flows',
  singleFlow: '/flows/:flowId',
  flowWizard: '/flow-wizard',
  setupChecklist: '/setup-checklist',
  // Tenant-level "Connect your systems + Bring in your data" page.
  // Distinct from `setupChecklist` (platform operator infrastructure).
  setup: '/setup',
  knowledgeLookup: '/knowledge-lookup',
  connections: '/connections',
  singleConnection: '/connections/:connectionId',
  tables: '/tables',
  singleTable: '/tables/:tableId',
  todos: '/todos',
  singleTodo: '/todos/:todoId',
  settings: '/settings',
  releases: '/releases',
  singleRelease: '/releases/:releaseId',
  mcp: '/mcp',
  brains: '/brains',
  singleBrain: '/brains/:brainId',
  leadGen: '/lead-gen',
  leadGenEmailHarvest: '/lead-gen/email-harvest',
  chatbots: '/chatbots',
  singleChatbot: '/chatbots/:chatbotId',
  knowledgeBase: '/knowledge-base',
  agents: '/agents',
  singleAgent: '/agents/:agentId',
  crews: '/crews',
  newCrew: '/crews/new',
  singleCrew: '/crews/:crewId',
  newCrewProject: '/crews/:crewId/projects/new',
  singleCrewProject: '/crews/:crewId/projects/:crewProjectId',
  runners: '/runners',
  tasks: '/tasks',
  taskSession: '/tasks/:agentId/:sessionId',
  scheduledTasks: '/tasks/scheduled',
  integrations: '/integrations',
  channels: '/channels',
  locations: '/locations',
  apiKeys: '/api-keys',
  secrets: '/secrets',
  meetings: '/meetings',
  meetingDetail: '/meetings/:meetingId',
  documents: '/documents',
  sandboxes: '/sandboxes',
  workspace: '/workspace',
  phoneNumbers: '/phone-numbers',
  voiceCalls: '/voice-calls',
  voiceCallDetail: '/voice-calls/:callId',
  customers: '/customers',
  customerPipeline: '/customers/pipeline',
  customerFunnels: '/customers/funnels',
  customerDetail: '/customers/:customerId',
  customerWebhooks: '/customer-webhooks',
  sources: '/sources',
  sourceDetail: '/sources/:sourceId',
  emailCampaigns: '/email-campaigns',
  newEmailCampaign: '/email-campaigns/new',
  emailCampaignDetail: '/email-campaigns/:campaignId',
  campaigns: '/campaigns',
  newCampaign: '/campaigns/new',
  campaignDetail: '/campaigns/:campaignId',
  campaignEdit: '/campaigns/:campaignId/edit',
  signupForms: '/signup-forms',
  signupFormNew: '/signup-forms/new',
  signupFormEdit: '/signup-forms/:formId',
  surveys: '/surveys',
  surveyNew: '/surveys/new',
  surveyEdit: '/surveys/:surveyId',
  sendingDomains: '/settings/sending-domains',
  messagingUsage: '/settings/messaging-usage',
  staticListsImport: '/static-lists/import',
  expenseReceipts: '/expense-receipts',
  expenseReceiptDetail: '/expense-receipts/:receiptId',
  products: '/products',
  productDetail: '/products/:productId',
  productDecoratorNew: '/products/:productId/decorate/new',
  productDecorator: '/products/:productId/decorate/:imageId',
  quotes: '/quotes',
  quoteBuilderNew: '/quotes/new',
  quoteBuilder: '/quotes/:quoteId/edit',
  quoteDetail: '/quotes/:quoteId',
  orders: '/orders',
  orderDetail: '/orders/:orderId',
  invoices: '/invoices',
  invoiceDetail: '/invoices/:invoiceId',
  commerceConnections: '/commerce-connections',
  connectedTools: '/connected-tools',
  wholesaleSuppliers: '/wholesale-suppliers',
  qrCodes: '/qr-codes',
  landingPages: '/landing-pages',
  landingPageEditor: '/landing-pages/:pageId/edit',
  findLeads: '/find-leads',
  leadProfiles: '/lead-profiles',
  leads: '/leads',
  leadProfileDetail: '/lead-profiles/:profileId',
  socialStudio: '/social-studio',
  socialStudioEditor: '/social-studio/editor/:videoId',
  socialStudioEditorNew: '/social-studio/editor/new',
  socialStudioLibrary: '/social-studio/library',
  socialStudioLibraryDetail: '/social-studio/library/:videoId',
  // Deep-link compatibility — these paths now redirect to the editor
  // with `?openPanel=…`. Kept indefinitely so old bookmarks don't 404.
  socialStudioBrandKit: '/social-studio/brand-kit',
  socialStudioAvatars: '/social-studio/avatars',
  socialStudioAvatarNew: '/social-studio/avatars/new',
  socialStudioAvatarDetail: '/social-studio/avatars/:avatarId',
  socialStudioVideoNew: '/social-studio/videos/new',
  socialStudioTemplates: '/social-studio/templates',
  socialStudioTemplateRender: '/social-studio/templates/:templateId/render',
  growthOs: '/growth-os',
  reviews: '/reviews',
  reviewDetail: '/reviews/:reviewId',
  documentTemplates: '/document-templates',
  dashboard: '/dashboard',
  liveSessions: '/live-sessions',
  agentMemory: '/agent-memory',
  // Memory console sub-routes (mem0-style left-rail shell). Each section is
  // its own route under /agent-memory; all render inside <AdminMemoryShell>.
  agentMemoryMemories: '/agent-memory/memories',
  agentMemoryReview: '/agent-memory/review',
  agentMemoryCuration: '/agent-memory/curation',
  agentMemoryActivity: '/agent-memory/activity',
  agentMemoryEvents: '/agent-memory/events',
  agentMemoryExports: '/agent-memory/exports',
  agentMemoryGraph: '/agent-memory/graph',
  agentMemoryIntelligence: '/agent-memory/intelligence',
  agentMemoryTuning: '/agent-memory/tuning',
  agentMemoryPrecedence: '/agent-memory/precedence',
  agentMemoryReasoning: '/agent-memory/reasoning',
  agentMemoryProcedures: '/agent-memory/procedures',
  agentMemoryChecklists: '/agent-memory/checklists',
  agentMemoryDecompositions: '/agent-memory/decompositions',
  agentMemoryCatalog: '/agent-memory/catalog',
  agentMemoryMeshKeys: '/agent-memory/mesh-keys',
  agentMemoryOAuthClients: '/agent-memory/oauth-clients',
  agentMemorySell: '/agent-memory/sell',
  agentMemoryBehavior: '/agent-memory/behavior',
  agentMemoryPredictions: '/agent-memory/predictions',
  agentMemoryOutcomeLoop: '/agent-memory/outcome-loop',
  agentMemoryCalibration: '/agent-memory/calibration',
  agentMemoryIdeas: '/agent-memory/ideas',
  agentMemoryAlerts: '/agent-memory/alerts',
  agentMemoryCompliance: '/agent-memory/compliance',
  agentMemoryInstall: '/agent-memory/install',
  agentMemoryApiKeys: '/agent-memory/api-keys',
  agentMemoryUsage: '/agent-memory/usage',
  agentMemorySettings: '/agent-memory/settings',
  // Phase 6 — unified Memory dashboard. Replaces the old per-tab
  // AdminMemoryPage. Shows stats + insights + subjects + recent
  // memories on one page; drills into subject detail via the
  // /memory/subjects/:kind/:externalId child route.
  memoryDashboard: '/memory',
  // The END-USER counterpart to the operator console: "what we remember about
  // you", with provenance, correction and forget. Deliberately NOT under
  // /memory — that route is the admin surface, and the two audiences want
  // opposite things from the same rows.
  myMemory: '/my-memory',
  memorySubject: '/memory/subjects/:kind/:externalId',
  // Triggers — webhook + memory-channel alert rules. Frontend for
  // the existing Phase 3j memory_alert_rule backend.
  triggers: '/triggers',
  // Platform-admin license management (Phase 7). Issue/revoke
  // license keys for desktop + self-host engines; manage per-
  // platform license states (cap, plan tier, features) for the
  // multi-tenant SaaS path.
  platformLicense: '/platform/license',
  // Lattice memory search console — operator-facing semantic / BM25
  // search over the project's memory store. Backed by the existing
  // /admin/memory/search endpoint (the page is a focused UX wrapper,
  // not a new backend surface).
  latticeSearch: '/lattice-search',
  // Lattice break queue — operator dashboard listing recently emitted
  // pattern_break contact events ranked by predicted revenue at risk.
  // Reuses the existing /v1/projects/:projectId/contact-events endpoint
  // filtered to eventType=pattern_break.
  latticeBreakQueue: '/lattice-break-queue',
  // Lattice per-contact context bundle — destination for "View
  // patterns" clicks from the Break Queue. Wraps the existing
  // GET /v1/projects/:projectId/lattice/contacts/:contactId/context
  // endpoint (single round-trip for patterns + recent events +
  // recent memories).
  latticeContact: '/lattice-contacts/:contactId',
  dataCatalog: '/data-catalog',
  gptBuilder: '/gpt-builder',
  gptBuilderWizard: '/gpt-builder/wizard',
  orgDashboard: '/org-dashboard',
  orgChart: '/org-chart',
  orgProjects: '/org-projects',
  orgProjectBoard: '/org-projects/:orgProjectId',
  engagementRules: '/engagement-rules',
  promotions: '/promotions',
  rewards: '/rewards',
  creativeAssets: '/creative-assets',
  socialThumbnails: '/social-thumbnails',
  contactMemory: '/contact-memory',
  messageTemplates: '/message-templates',
  media: '/media',
  engagementDispatches: '/engagement-dispatches',
  commsDefaults: '/communications-defaults',
  linkedExtensions: '/linked-extensions',
};

export const isMac = () => {
  return /(Mac)/i.test(navigator.userAgent);
};
