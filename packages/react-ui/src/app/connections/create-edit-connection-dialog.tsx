import {
  getAuthPropertyForValue,
  PieceAuthProperty,
  PieceMetadataModel,
  PieceMetadataModelSummary,
  PropertyType,
} from '@activepieces/pieces-framework';
import {
  ApFlagId,
  AppConnectionScope,
  AppConnectionType,
  AppConnectionWithoutSensitiveData,
  BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE,
  isNil,
  UpsertAppConnectionRequestBody,
} from '@activepieces/shared';
import { typeboxResolver } from '@hookform/resolvers/typebox';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useEffectOnce } from 'react-use';
import { toast } from 'sonner';

import { ApMarkdown } from '@/components/custom/markdown';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormError,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { SkeletonList } from '@/components/ui/skeleton';
import { AssignConnectionToProjectsControl } from '@/features/connections/components/assign-global-connection-to-projects';
import { appConnectionsMutations } from '@/features/connections/lib/app-connections-hooks';
import { oauthAppsQueries } from '@/features/connections/lib/oauth-apps-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { oauth2Utils, PiecesOAuth2AppsMap } from '@/lib/oauth2-utils';

import { newConnectionUtils } from '../../features/connections/lib/utils';
import { formUtils } from '../../features/pieces/lib/form-utils';

import { BasicAuthConnectionSettings } from './basic-secret-connection-settings';
import { ComposioConnectionSection } from './composio-connection-settings';
import { CustomAuthConnectionSettings } from './custom-auth-connection-settings';
import { MutliAuthList, AuthListItem } from './multi-auth-list';
import { NativeOAuthConnectionSection } from './native-oauth-connection-settings';
import { OAuth2ConnectionSettings } from './oauth2-connection-settings';
import { SecretTextConnectionSettings } from './secret-text-connection-settings';

function CreateOrEditConnectionSection({
  piece,
  reconnectConnection,
  isGlobalConnection,
  externalIdComingFromSdk,
  setOpen,
  selectedAuth,
  onTryAnotherMethodButtonClicked,
  showTryAnotherMethodButton,
}: CreateOrEditConnectionSectionProps) {
  const formSchema = formUtils.buildConnectionSchema(selectedAuth.authProperty);
  const { externalId, displayName } = newConnectionUtils.getConnectionName(
    piece,
    reconnectConnection,
    externalIdComingFromSdk,
  );
  const { data: redirectUrl } = flagsHooks.useFlag<string>(
    ApFlagId.THIRD_PARTY_AUTH_PROVIDER_REDIRECT_URL,
  );
  const form = useForm<{
    request: UpsertAppConnectionRequestBody & {
      projectIds: string[];
    };
  }>({
    defaultValues: {
      request: {
        ...newConnectionUtils.createDefaultValues({
          auth: selectedAuth.authProperty,
          suggestedExternalId: externalId,
          suggestedDisplayName: displayName,
          pieceName: piece.name,
          oauth2App: selectedAuth.oauth2App,
          grantType: selectedAuth.grantType,
          redirectUrl: redirectUrl ?? '',
        }),
        projectIds: reconnectConnection?.projectIds ?? [],
        pieceVersion: piece.version,
      },
    },
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: typeboxResolver(formSchema),
  });

  useEffectOnce(() => {
    form.trigger();
  });
  const [errorMessage, setErrorMessage] = useState('');
  const [connectionScope, setConnectionScope] = useState<AppConnectionScope>(AppConnectionScope.PROJECT);

  const { mutate: upsertConnection, isPending } =
    appConnectionsMutations.useUpsertAppConnection({
      isGlobalConnection,
      reconnectConnection,
      externalIdComingFromSdk,
      setErrorMessage,
      form,
      setOpen,
      connectionScope,
    });

  return (
    <>
      <DialogHeader className="mb-0">
        <DialogTitle className="px-5">
          <div className="flex items-center gap-2">
            {reconnectConnection
              ? t('Reconnect {displayName} Connection', {
                  displayName: reconnectConnection.displayName,
                })
              : t('Connect to {displayName}', {
                  displayName: piece.displayName,
                })}
          </div>
        </DialogTitle>
        <DialogDescription></DialogDescription>
      </DialogHeader>

      <Form {...form}>
        <form className="flex flex-col gap-3 ">
          <ScrollArea
            className="px-2"
            viewPortClassName="max-h-[calc(70vh-180px)] px-4 mb-1"
          >
            {' '}
            <ApMarkdown
              markdown={selectedAuth.authProperty.description}
              variables={{
                redirectUrl: redirectUrl ?? '',
              }}
            ></ApMarkdown>
            {selectedAuth.authProperty.description && (
              <Separator className="my-4" />
            )}
            {(isNil(externalIdComingFromSdk) ||
              externalIdComingFromSdk === '') && (
              <FormField
                name="request.displayName"
                control={form.control}
                render={({ field }) => (
                  <FormItem className="flex flex-col gap-2">
                    <FormLabel htmlFor="displayName">
                      {t('Connection Name')}
                    </FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        required
                        id="displayName"
                        type="text"
                        placeholder={t('Connection name')}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              ></FormField>
            )}
            {isGlobalConnection && (
              <div className="my-4 flex flex-col gap-4">
                <AssignConnectionToProjectsControl
                  control={form.control}
                  name="request.projectIds"
                />
                {isGlobalConnection && isNil(reconnectConnection) && (
                  <div>
                    <FormField
                      control={form.control}
                      name="request.externalId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('External ID')}</FormLabel>
                          <Input {...field} />
                        </FormItem>
                      )}
                    ></FormField>
                  </div>
                )}
              </div>
            )}
            {!isGlobalConnection && isNil(reconnectConnection) && (
              <div className="my-4 flex flex-col gap-2">
                <FormLabel>{t('Who can use this connection?')}</FormLabel>
                <div className="flex flex-col gap-2">
                  <label
                    className={`flex items-start gap-3 p-3 border rounded-md cursor-pointer transition-colors ${
                      connectionScope === AppConnectionScope.PROJECT
                        ? 'border-primary bg-primary/5'
                        : 'hover:bg-muted/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="connectionScope"
                      value={AppConnectionScope.PROJECT}
                      checked={connectionScope === AppConnectionScope.PROJECT}
                      onChange={() => setConnectionScope(AppConnectionScope.PROJECT)}
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-sm font-medium">{t('Share with team')}</span>
                      <p className="text-xs text-muted-foreground">
                        {t('Everyone in this project can see and use this connection.')}
                      </p>
                    </div>
                  </label>
                  <label
                    className={`flex items-start gap-3 p-3 border rounded-md cursor-pointer transition-colors ${
                      connectionScope === AppConnectionScope.USER
                        ? 'border-primary bg-primary/5'
                        : 'hover:bg-muted/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="connectionScope"
                      value={AppConnectionScope.USER}
                      checked={connectionScope === AppConnectionScope.USER}
                      onChange={() => setConnectionScope(AppConnectionScope.USER)}
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-sm font-medium">{t('Just for me')}</span>
                      <p className="text-xs text-muted-foreground">
                        {t('Only you can see and use this connection.')}
                      </p>
                    </div>
                  </label>
                </div>
              </div>
            )}
            <div className="mt-3.5">
              <ConnectionSettings selectedAuth={selectedAuth} piece={piece} />
            </div>
          </ScrollArea>
          {errorMessage && (
            <FormError
              formMessageId="create-connection-server-error-message"
              className="text-left px-6"
            >
              {errorMessage}
            </FormError>
          )}
          <DialogFooter className="mt-0">
            <div className="mx-5 flex gap-2 w-full">
              {showTryAnotherMethodButton && (
                <Button
                  variant="outline"
                  type="button"
                  onClick={onTryAnotherMethodButtonClicked}
                >
                  {t('Try another method')}
                </Button>
              )}
              <div className="grow"></div>
              <DialogClose asChild>
                <Button variant="outline">{t('Cancel')}</Button>
              </DialogClose>
              <Button
                onClick={(e) => form.handleSubmit(() => upsertConnection())(e)}
                loading={isPending}
                type="submit"
                disabled={!form.formState.isValid}
              >
                {t('Save')}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
function ConnectionSettings({ selectedAuth, piece }: ConnectionSettingsProps) {
  switch (selectedAuth.authProperty.type) {
    case PropertyType.SECRET_TEXT:
      return (
        <SecretTextConnectionSettings
          authProperty={selectedAuth.authProperty}
        />
      );
    case PropertyType.BASIC_AUTH:
      return (
        <BasicAuthConnectionSettings authProperty={selectedAuth.authProperty} />
      );
    case PropertyType.CUSTOM_AUTH:
      return (
        <CustomAuthConnectionSettings
          authProperty={selectedAuth.authProperty}
        />
      );
    case PropertyType.OAUTH2:
      if (isNil(selectedAuth.grantType) || isNil(selectedAuth.oauth2App)) {
        return <div>Error: Grant type and OAuth2 app are required</div>;
      }
      return (
        <OAuth2ConnectionSettings
          authProperty={selectedAuth.authProperty}
          piece={piece}
          grantType={selectedAuth.grantType}
          oauth2App={selectedAuth.oauth2App}
        />
      );
  }
}

function CreateOrEditConnectionDialogContent(
  props: CreateOrEditConnectionDialogContentProps,
) {
  const piece = props.piece;
  const queryClient = useQueryClient();
  const [selectedAuth, setSelectedAuth] = useState<AuthListItem | null>(
    piece.auth
      ? getInitiallySelectedAuthListItem(
          piece.auth,
          props.reconnectConnection,
          props.piecesOAuth2AppsMap,
          piece.name,
        )
      : null,
  );
  const [showMultiAuthList, setShowMultiAuthList] = useState(false);
  const [forceLegacyFlow, setForceLegacyFlow] = useState(false);

  // Check if an existing provider connection can be reused
  const projectId = authenticationSession.getProjectId();
  const { data: existingProviderConnection, isPending: existingProviderPending } = useQuery({
    queryKey: ['provider-connection-check', piece.name, projectId],
    queryFn: async () => {
      if (!projectId) return null;
      try {
        const result = await api.get<{
          method: 'native' | 'composio';
          providerSlug: string | null;
          hasCredentials: boolean;
        }>(
          `/v1/projects/${projectId}/oauth/method-for-piece/${encodeURIComponent(piece.name)}`,
        );
        if (!result?.providerSlug) return null;

        // Check if a connection with this providerSlug already exists
        const connections = await api.get<{ data: Array<{ id: string; providerSlug: string | null; displayName: string }> }>(
          '/v1/app-connections',
          { projectId, limit: 100 },
        );
        const match = connections?.data?.find(c => c.providerSlug === result.providerSlug);
        return match ? { connectionId: match.id, displayName: match.displayName, providerSlug: result.providerSlug } : null;
      }
      catch { return null; }
    },
    enabled: !!projectId && !!piece.auth && !props.reconnectConnection,
    staleTime: 60000,
  });

  // Check if native OAuth is enabled for this piece's provider
  const { data: oauthMethod, isPending: oauthMethodPending } = useQuery({
    queryKey: ['oauth-method', piece.name, projectId],
    queryFn: async () => {
      if (!projectId) return null;
      return api.get<{
        method: 'native' | 'composio';
        providerSlug: string | null;
        hasCredentials: boolean;
        provider: {
          slug: string;
          displayName: string;
          defaultScopes: string[];
          requiredConfig?: Array<{
            name: string;
            label: string;
            description?: string;
            prefix?: string;
            suffix?: string;
            pattern?: string;
            example?: string;
          }>;
        } | null;
      }>(
        `/v1/projects/${projectId}/oauth/method-for-piece/${encodeURIComponent(piece.name)}`,
      );
    },
    enabled: !!projectId && !!piece.auth,
    staleTime: 60000,
  });

  if (isNil(piece.auth)) {
    return null;
  }

  // While the metadata queries (oauth-method + existing-connection-check)
  // resolve, render a unified loading state — NOT the legacy form. Prior
  // behaviour: queries took up to ~15s; during that window `useNativeOAuth`
  // was false and the dialog rendered `CreateOrEditConnectionSection`
  // (legacy "paste your token" UI), then suddenly swapped to the native
  // OAuth panel once data arrived. Operators reported the swap as
  // confusing. Skipping the wrong-path render entirely is cleaner.
  //
  // Reconnect flow skips this guard — the operator already knows what
  // they're doing, and the existing-connection query is disabled for
  // reconnects so it'd never settle.
  const isOAuthMetadataLoading =
    !props.reconnectConnection &&
    (oauthMethodPending || existingProviderPending);

  if (isOAuthMetadataLoading) {
    return (
      <>
        <DialogHeader className="mb-0">
          <DialogTitle className="px-5">
            <div className="flex items-center gap-2">
              {t('Connect to {displayName}', { displayName: piece.displayName })}
            </div>
          </DialogTitle>
        </DialogHeader>
        <div className="px-5">
          <SkeletonList numberOfItems={4} className="h-7 mt-2" />
        </div>
      </>
    );
  }

  const useNativeOAuth =
    !forceLegacyFlow &&
    oauthMethod?.method === 'native' &&
    oauthMethod.hasCredentials &&
    oauthMethod.provider &&
    selectedAuth?.authProperty &&
    (selectedAuth.authProperty as any).type === 'OAUTH2';

  const useComposioOAuth =
    !forceLegacyFlow &&
    oauthMethod?.method === 'composio' &&
    selectedAuth?.authProperty &&
    (selectedAuth.authProperty as any).type === 'OAUTH2';

  const hasPredefinedOAuth2App = !isNil(
    oauth2Utils.getPredefinedOAuth2App(props.piecesOAuth2AppsMap, piece.name),
  );
  // Re-enabled 2026-05-22. Composio routing is now decided server-side
  // by /method-for-piece (env flag + per-provider override) — when that
  // endpoint returns method='composio', `useComposio` is set on the
  // selected auth and the ComposioConnectionSection render branch below
  // takes over. Keep this true so the auth picker offers both paths
  // when the provider supports them.
  const hasComposioAvailable = oauthMethod?.method === 'composio';
  const hasMultipleAuth =
    Array.isArray(piece.auth) ||
    doesAuthPropertySupportBothGrantTypes(piece.auth) ||
    hasPredefinedOAuth2App ||
    hasComposioAvailable ||
    !!useNativeOAuth;
  // If an existing provider connection can be reused, offer it as the
  // primary option. Skip when the caller forces an externalId (Growth
  // OS pillar connections like GBP / calendar): the `/use-for-piece`
  // server endpoint can't preserve a custom externalId, so a "reuse"
  // here would silently fail to register the pillar connection.
  const canReuseConnection =
    !forceLegacyFlow
    && !props.reconnectConnection
    && existingProviderConnection
    && !props.externalIdComingFromSdk;

  return (
    <>
      {!showMultiAuthList && canReuseConnection && (
        <>
          <DialogHeader className="px-5">
            <DialogTitle>
              {t('Connect to {displayName}', { displayName: piece.displayName })}
            </DialogTitle>
            <DialogDescription className="pt-2">
              {t('An existing {provider} connection can be used for this service.', {
                provider: existingProviderConnection.displayName,
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center py-6 gap-3">
            <Button
              size="lg"
              onClick={async () => {
                try {
                  const result = await api.post<{ success: boolean; error?: string }>(
                    `/v1/app-connections/${existingProviderConnection.connectionId}/use-for-piece`,
                    { pieceName: piece.name },
                  );
                  // The endpoint returns { success: false, error } with
                  // HTTP 200 on benign failures (connection not found in
                  // this project, etc.). Fall through to the legacy auth
                  // flow so the operator can connect fresh.
                  if (result?.success === false) {
                    setForceLegacyFlow(true);
                    return;
                  }
                  // Immediate visible feedback. Previous behaviour: dialog
                  // closed silently, leaving the wizard tile / pillar
                  // badge still rendering stale "not connected" state
                  // until the invalidation refetch (~500ms-1s later)
                  // settled — operators perceived the click as a no-op
                  // and clicked again. The toast confirms success the
                  // moment the POST returns 200.
                  toast.success(
                    t('Connected {name}', { name: piece.displayName }),
                  );
                  // Close the dialog FIRST. The invalidations below are
                  // fire-and-forget — awaiting them was the QA-visible
                  // bug: invalidateQueries resolves only when every
                  // refetch completes, and a slow / failing refetch
                  // (e.g. a competing `app-connections` query on the
                  // /connections page) would block `setOpen(false)`.
                  props.setOpen(false);
                  void queryClient.invalidateQueries({ queryKey: ['app-connections'] });
                  void queryClient.invalidateQueries({ queryKey: ['onboarding-status', projectId] });
                  void queryClient.invalidateQueries({ queryKey: ['oauth-method', piece.name, projectId] });
                  void queryClient.invalidateQueries({ queryKey: ['provider-connection-check', piece.name, projectId] });
                } catch {
                  // Fall through to other auth methods
                  setForceLegacyFlow(true);
                }
              }}
            >
              {t('Use {name}', { name: existingProviderConnection.displayName })}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setForceLegacyFlow(true)}
            >
              {t('Connect a different account')}
            </Button>
          </div>
        </>
      )}
      {!showMultiAuthList && !canReuseConnection && useNativeOAuth && oauthMethod?.provider && (
        <NativeOAuthConnectionSection
          piece={piece}
          providerSlug={oauthMethod.provider.slug}
          displayName={piece.displayName}
          defaultScopes={oauthMethod.provider.defaultScopes ?? []}
          requiredConfig={oauthMethod.provider.requiredConfig ?? []}
          setOpen={props.setOpen}
          onTryAnotherMethodButtonClicked={() => setForceLegacyFlow(true)}
          showTryAnotherMethodButton={hasMultipleAuth}
          externalId={props.externalIdComingFromSdk ?? undefined}
        />
      )}
      {!showMultiAuthList && !canReuseConnection && useComposioOAuth && (
        <ComposioConnectionSection
          piece={piece}
          setOpen={props.setOpen}
          onTryAnotherMethodButtonClicked={() => setForceLegacyFlow(true)}
          showTryAnotherMethodButton={hasMultipleAuth}
        />
      )}
      {!showMultiAuthList && !canReuseConnection && !useNativeOAuth && !useComposioOAuth && selectedAuth && (
        <CreateOrEditConnectionSection
          {...props}
          selectedAuth={selectedAuth}
          onTryAnotherMethodButtonClicked={() => setShowMultiAuthList(true)}
          showTryAnotherMethodButton={hasMultipleAuth}
        />
      )}
      {showMultiAuthList && hasMultipleAuth && piece.auth && selectedAuth && (
        <MutliAuthList
          pieceName={piece.name}
          piecesOAuth2AppsMap={props.piecesOAuth2AppsMap}
          selectedItem={selectedAuth}
          pieceAuth={Array.isArray(piece.auth) ? piece.auth : [piece.auth]}
          setSelectedItem={setSelectedAuth}
          confirmSelectedItem={() => {
            setShowMultiAuthList(false);
          }}
        />
      )}
    </>
  );
}

CreateOrEditConnectionDialogContent.displayName =
  'CreateOrEditConnectionDialogContent';

function CreateOrEditConnectionDialog({
  piece,
  open,
  setOpen,
  reconnectConnection,
  isGlobalConnection,
  externalIdComingFromSdk,
}: ConnectionDialogProps) {
  const { data: piecesOAuth2AppsMap, isPending: loadingPiecesOAuth2AppsMap } =
    oauthAppsQueries.usePiecesOAuth2AppsMap();
  return (
    <Dialog open={open} onOpenChange={(open) => setOpen(open)} key={piece.name}>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className="max-h-[70vh] px-0  min-w-[450px] max-w-[450px] lg:min-w-[650px] lg:max-w-[650px] overflow-y-auto"
      >
        {loadingPiecesOAuth2AppsMap && hasOAuth2PieceAuth(piece) ? (
          <>
            <DialogHeader className="mb-0">
              <DialogTitle className="px-5">
                <div className="flex items-center gap-2">
                  {reconnectConnection
                    ? t('Reconnect {displayName} Connection', {
                        displayName: reconnectConnection.displayName,
                      })
                    : t('Connect to {displayName}', {
                        displayName: piece.displayName,
                      })}
                </div>
              </DialogTitle>
            </DialogHeader>
            <SkeletonList numberOfItems={4} className="h-7 mt-2"></SkeletonList>
          </>
        ) : (
          <CreateOrEditConnectionDialogContent
            piece={piece}
            piecesOAuth2AppsMap={piecesOAuth2AppsMap ?? {}}
            setOpen={setOpen}
            reconnectConnection={reconnectConnection}
            isGlobalConnection={isGlobalConnection}
            externalIdComingFromSdk={externalIdComingFromSdk}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
function hasOAuth2PieceAuth(
  piece: PieceMetadataModelSummary | PieceMetadataModel,
) {
  if (isNil(piece.auth)) {
    return false;
  }
  if (Array.isArray(piece.auth)) {
    return piece.auth.some((auth) => auth.type === PropertyType.OAUTH2);
  }
  return piece.auth.type === PropertyType.OAUTH2;
}

CreateOrEditConnectionDialog.displayName = 'CreateOrEditConnectionDialog';
export { CreateOrEditConnectionDialog, CreateOrEditConnectionDialogContent };

function getInitallySelectedAuthProperty(
  auth: PieceAuthProperty[] | PieceAuthProperty,
  reconnectConnection: AppConnectionWithoutSensitiveData | null,
): PieceAuthProperty | undefined {
  if (Array.isArray(auth)) {
    if (reconnectConnection) {
      return getAuthPropertyForValue({
        authValueType: reconnectConnection.type,
        pieceAuth: auth,
      });
    }
    return auth.at(0);
  }
  return auth;
}

function getInitiallySelectedAuthListItem(
  auth: PieceAuthProperty[] | PieceAuthProperty,
  reconnectConnection: AppConnectionWithoutSensitiveData | null,
  _piecesOAuth2AppsMap: PiecesOAuth2AppsMap,
  _pieceName: string,
): AuthListItem | null {
  const authProperty = getInitallySelectedAuthProperty(
    auth,
    reconnectConnection,
  );
  if (!authProperty) {
    return null;
  }
  // Per the 2026-05-16 Composio deactivation: never preselect the
  // Composio path. Previously this function read `composioAvailable`
  // from the OAuth2 apps map and set `useComposio: true` whenever
  // Composio offered the piece — which bypassed the MultiAuthList
  // picker entirely. That was the actual root cause of operators
  // landing on Composio's HubSpot consent screen even after the
  // picker was deactivated.
  if (authProperty.type === PropertyType.OAUTH2) {
    return {
      authProperty,
      grantType: oauth2Utils.getGrantType(authProperty),
      oauth2App: {
        oauth2Type: AppConnectionType.OAUTH2,
        clientId: null,
      },
      useComposio: false,
    };
  }
  return {
    authProperty,
    grantType: null,
    oauth2App: null,
    useComposio: false,
  };
}
function doesAuthPropertySupportBothGrantTypes(
  authProperty: PieceAuthProperty | PieceAuthProperty[],
): boolean {
  if (Array.isArray(authProperty)) {
    return authProperty.some(doesAuthPropertySupportBothGrantTypes);
  }
  return (
    authProperty.type === PropertyType.OAUTH2 &&
    authProperty.grantType === BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE
  );
}
type ConnectionDialogProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  open: boolean;
  setOpen: (
    open: boolean,
    connection?: AppConnectionWithoutSensitiveData,
  ) => void;
  reconnectConnection: AppConnectionWithoutSensitiveData | null;
  isGlobalConnection: boolean;
  externalIdComingFromSdk?: string | null;
};

type CreateOrEditConnectionDialogContentProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  piecesOAuth2AppsMap: PiecesOAuth2AppsMap;
  reconnectConnection: AppConnectionWithoutSensitiveData | null;
  isGlobalConnection: boolean;
  externalIdComingFromSdk?: string | null;
  setOpen: (
    open: boolean,
    connection?: AppConnectionWithoutSensitiveData,
  ) => void;
};

type CreateOrEditConnectionSectionProps =
  CreateOrEditConnectionDialogContentProps & {
    onTryAnotherMethodButtonClicked: () => void;
    showTryAnotherMethodButton: boolean;
    selectedAuth: AuthListItem;
  };

type ConnectionSettingsProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  selectedAuth: AuthListItem;
};
