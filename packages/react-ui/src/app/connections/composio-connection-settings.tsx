import {
  PieceMetadataModel,
  PieceMetadataModelSummary,
} from '@activepieces/pieces-framework';
import {
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form';
import { composioApi } from '@/features/connections/lib/api/composio-api';
import { authenticationSession } from '@/lib/authentication-session';

type ComposioConnectionSectionProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  setOpen: (
    open: boolean,
    connection?: AppConnectionWithoutSensitiveData,
  ) => void;
  onTryAnotherMethodButtonClicked: () => void;
  showTryAnotherMethodButton: boolean;
};

export function ComposioConnectionSection({
  piece,
  setOpen,
  onTryAnotherMethodButtonClicked,
  showTryAnotherMethodButton,
}: ComposioConnectionSectionProps) {
  const [status, setStatus] = useState<
    'idle' | 'connecting' | 'error'
  >('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const queryClient = useQueryClient();

  const handleConnect = async () => {
    setStatus('connecting');
    setErrorMessage('');

    try {
      const projectId = authenticationSession.getProjectId();
      if (!projectId) {
        throw new Error('No project selected');
      }

      const { redirectUrl, composioAccountId } = await composioApi.initiate({
        pieceName: piece.name,
        projectId,
        displayName: piece.displayName,
      });

      const winFeatures = [
        'resizable=no',
        'toolbar=no',
        'left=100',
        'top=100',
        'scrollbars=no',
        'menubar=no',
        'status=no',
        'directories=no',
        'location=no',
        'width=600',
        'height=800',
      ].join(', ');
      const popup = window.open(redirectUrl, '_blank', winFeatures);
      if (!popup || popup.closed) {
        throw new Error('Popup blocked. Please allow popups for this site and try again.');
      }

      // Wait for the popup to close (Composio shows its own success page)
      await new Promise<void>((resolve) => {
        const pollClosed = setInterval(() => {
          if (!popup || popup.closed) {
            clearInterval(pollClosed);
            resolve();
          }
        }, 500);
      });

      // After popup closes, call backend to finalize the connection
      const result = await composioApi.finalize({
        composioAccountId,
        pieceName: piece.name,
        projectId,
        displayName: piece.displayName,
      });
      if (!result.success) {
        throw new Error(result.error || 'Connection failed');
      }

      await queryClient.invalidateQueries({ queryKey: ['app-connections'] });
      setOpen(false);
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error ? err.message : 'Connection failed',
      );
    }
  };

  return (
    <>
      <DialogHeader className="mb-0">
        <DialogTitle className="px-5">
          <div className="flex items-center gap-2">
            {t('Connect to {displayName}', {
              displayName: piece.displayName,
            })}
          </div>
        </DialogTitle>
        <DialogDescription className="px-5">
          {t(
            'Connect through Composio. No OAuth app setup is required.',
          )}
        </DialogDescription>
      </DialogHeader>

      <div className="px-5 mt-4">
        <div className="border border-solid p-4 rounded-lg gap-3 flex items-center">
          <div className="rounded-full border border-solid p-1.5 flex items-center justify-center">
            <img src={piece.logoUrl} className="w-6 h-6" alt="" />
          </div>
          <div className="text-sm font-medium">{piece.displayName}</div>
          <div className="grow"></div>
          <Button
            size="sm"
            variant="basic"
            type="button"
            loading={status === 'connecting'}
            onClick={handleConnect}
          >
            {t('Connect')}
          </Button>
        </div>
      </div>

      {errorMessage && (
        <FormError
          formMessageId="composio-connection-error"
          className="text-left px-6 mt-2"
        >
          {errorMessage}
        </FormError>
      )}

      <DialogFooter className="mt-4">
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
        </div>
      </DialogFooter>
    </>
  );
}
