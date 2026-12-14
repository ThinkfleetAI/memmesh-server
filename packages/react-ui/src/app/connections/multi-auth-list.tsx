import {
  OAuth2Property,
  PieceAuthProperty,
  PropertyType,
  DEFAULT_CONNECTION_DISPLAY_NAME,
  OAuth2Props,
} from '@activepieces/pieces-framework';
import {
  AppConnectionType,
  BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE,
  OAuth2GrantType,
} from '@activepieces/shared';
import deepEqual from 'deep-equal';
import { t } from 'i18next';

import {
  RadioGroupList,
  RadioGroupListItem,
} from '@/components/custom/radio-group-list';
import { Button } from '@/components/ui/button';
import {
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  OAuth2App,
  PiecesOAuth2AppsMap,
} from '@/lib/oauth2-utils';
import { formatUtils } from '@/lib/utils';

export function MutliAuthList({
  pieceAuth,
  setSelectedItem,
  confirmSelectedItem,
  piecesOAuth2AppsMap: _piecesOAuth2AppsMap,
  pieceName: _pieceName,
  selectedItem,
}: MutliAuthListProps) {
  // Re-enabled 2026-05-22 with explicit routing via /method-for-piece
  // (env flag AP_COMPOSIO_ENABLED + per-provider nativeOAuthEnabled
  // override) — removes the inconsistent "default-on-miss" behaviour
  // that caused the 2026-05-16 deactivation. When a piece has multiple
  // OAuth2 options, the picker still surfaces both so operators can
  // override per connection.
  const composioAvailable = true;
  const authItems: RadioGroupListItem<AuthListItem>[] = pieceAuth.flatMap(
    (auth) => {
      const displayName = getDisplayName(auth);
      if (auth.type === PropertyType.OAUTH2) {
        return createOAuth2Options(auth, composioAvailable);
      }

      return {
        label: displayName,
        value: { authProperty: auth, grantType: null, oauth2App: null, useComposio: false },
        description: '',
      };
    },
  );

  const selectedOption = authItems.find((auth) =>
    deepEqual(auth.value, selectedItem),
  );

  return (
    <>
      <DialogHeader className="mb-0">
        <DialogTitle className="px-5">
          <div className="flex items-center gap-2">
            {t('Select an Authentication Method')}
          </div>
        </DialogTitle>
      </DialogHeader>
      <RadioGroupList
        className="px-5 mt-5"
        items={authItems}
        onChange={setSelectedItem}
        value={selectedOption?.value ?? null}
      />
      <DialogFooter className="mt-4">
        <div className="mx-5 w-full flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">{t('Cancel')}</Button>
          </DialogClose>
          <Button variant="default" onClick={() => confirmSelectedItem()}>
            {t('Next')}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}

const getDisplayName = (auth: PieceAuthProperty): string => {
  if (
    auth.displayName !== DEFAULT_CONNECTION_DISPLAY_NAME &&
    auth.type !== PropertyType.OAUTH2
  ) {
    return auth.displayName;
  } else if (auth.type === PropertyType.OAUTH2) {
    return 'OAuth2';
  }
  return formatUtils.convertEnumToHumanReadable(auth.type);
};

function createOAuth2Options(
  auth: OAuth2Property<any>,
  composioAvailable = false,
): RadioGroupListItem<AuthListItem>[] {
  const options: RadioGroupListItem<AuthListItem>[] = [];
  const grantType = auth.grantType ?? OAuth2GrantType.AUTHORIZATION_CODE;

  const emptyOAuth2App: OAuth2App = {
    oauth2Type: AppConnectionType.OAUTH2,
    clientId: null,
  };

  if (composioAvailable) {
    options.push({
      label: t('OAuth2 (Recommended)'),
      value: {
        authProperty: auth,
        grantType: OAuth2GrantType.AUTHORIZATION_CODE,
        oauth2App: emptyOAuth2App,
        useComposio: true,
      },
      description: t(
        'Connect through Composio — no OAuth app setup required.',
      ),
    });
  }

  const canConnectWithOwnOAuth2App =
    grantType === OAuth2GrantType.AUTHORIZATION_CODE ||
    grantType === BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE;
  if (canConnectWithOwnOAuth2App) {
    options.push({
      label: `Custom OAuth2 App (Advanced)`,
      value: {
        authProperty: auth,
        grantType: OAuth2GrantType.AUTHORIZATION_CODE,
        oauth2App: emptyOAuth2App,
        useComposio: false,
      },
      description: t(
        'Connect using your own OAuth2 credentials for more flexibility and control.',
      ),
    });
  }

  const canConnectWithClientCredentials =
    grantType === OAuth2GrantType.CLIENT_CREDENTIALS ||
    grantType === BOTH_CLIENT_CREDENTIALS_AND_AUTHORIZATION_CODE;
  if (canConnectWithClientCredentials) {
    options.push({
      label: `Server-to-Server (Client Credentials)`,
      value: {
        authProperty: auth,
        grantType: OAuth2GrantType.CLIENT_CREDENTIALS,
        oauth2App: emptyOAuth2App,
        useComposio: false,
      },
      description: t(
        'Authenticate securely from your server using the Client Credentials flow. Ideal for backend integrations.',
      ),
    });
  }

  return options;
}

export type AuthListItem =
  | {
      authProperty: Exclude<PieceAuthProperty, OAuth2Property<any>>;
      grantType: null;
      oauth2App: null;
      useComposio: false;
    }
  | {
      authProperty: OAuth2Property<OAuth2Props>;
      grantType: OAuth2GrantType;
      oauth2App: OAuth2App;
      useComposio: boolean;
    };

type MutliAuthListProps = {
  pieceAuth: PieceAuthProperty[];
  setSelectedItem: (auth: AuthListItem) => void;
  confirmSelectedItem: () => void;
  piecesOAuth2AppsMap: PiecesOAuth2AppsMap;
  selectedItem: AuthListItem;
  pieceName: string;
};
