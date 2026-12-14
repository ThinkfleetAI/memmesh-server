import { Permission } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown, FilePen, LayoutTemplate, Plus, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { flowHooks } from './flow-hooks';

type NewFlowButtonProps = {
  variant?: 'default' | 'small';
  className?: string;
  folderId: string;
};

/**
 * Three-way new-flow entry point. The wizard is the highlighted
 * default for non-technical operators (mirrors the sidebar
 * "Create automation" CTA), with start-from-scratch and start-from-
 * template kept as power-user paths so we don't break existing flows.
 *
 * The "small" variant collapses to a single Plus icon that opens the
 * same dropdown — used in folder rows where a full button doesn't fit.
 */
export const NewFlowButton = ({
  variant = 'default',
  className,
  folderId,
}: NewFlowButtonProps) => {
  const navigate = useNavigate();
  const { checkAccess } = useAuthorization();
  const canWriteFlow = checkAccess(Permission.WRITE_FLOW);
  const { mutate: createFromScratch, isPending: isCreatePending } =
    flowHooks.useStartFromScratch(folderId);

  const goToWizard = () => {
    navigate(authenticationSession.appendProjectRoutePrefix('/flow-wizard'));
  };

  const goToTemplates = () => {
    navigate(authenticationSession.appendProjectRoutePrefix('/templates'));
  };

  return (
    <PermissionNeededTooltip hasPermission={canWriteFlow}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild disabled={!canWriteFlow}>
          <Button
            disabled={!canWriteFlow}
            variant={variant === 'small' ? 'ghost' : 'default'}
            size={variant === 'small' ? 'icon' : 'default'}
            className={cn(
              variant === 'small' ? '!bg-transparent' : '',
              className,
            )}
            loading={isCreatePending}
            onClick={(e) => e.stopPropagation()}
            data-testid="new-flow-button"
          >
            {variant === 'small' ? (
              <Plus className="h-4 w-4" />
            ) : (
              <>
                <Plus className="h-4 w-4 mr-2" />
                <span>{t('New Flow')}</span>
                <ChevronDown className="h-3.5 w-3.5 ml-1.5 opacity-70" />
              </>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              goToWizard();
            }}
            className="flex items-start gap-3 py-2.5"
          >
            <div className="size-7 rounded bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="size-3.5 text-primary" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium">{t('Guided wizard')}</div>
              <div className="text-xs text-muted-foreground">
                {t('Three steps. Pick a trigger, pick what should happen, save.')}
              </div>
            </div>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              createFromScratch();
            }}
            className="flex items-start gap-3 py-2.5"
          >
            <div className="size-7 rounded bg-muted flex items-center justify-center shrink-0 mt-0.5">
              <FilePen className="size-3.5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium">{t('Start from scratch')}</div>
              <div className="text-xs text-muted-foreground">
                {t('Open an empty flow in the builder. For power users.')}
              </div>
            </div>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              goToTemplates();
            }}
            className="flex items-start gap-3 py-2.5"
          >
            <div className="size-7 rounded bg-muted flex items-center justify-center shrink-0 mt-0.5">
              <LayoutTemplate className="size-3.5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium">{t('From a template')}</div>
              <div className="text-xs text-muted-foreground">
                {t('Browse the prebuilt template gallery.')}
              </div>
            </div>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </PermissionNeededTooltip>
  );
};
