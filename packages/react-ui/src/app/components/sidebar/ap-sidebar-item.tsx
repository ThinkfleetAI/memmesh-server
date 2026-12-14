import { LockKeyhole } from 'lucide-react';
import { ComponentType, SVGProps } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Dot } from '@/components/ui/dot';
import {
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar-shadcn';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export type SidebarItemType = {
  to: string;
  label: string;
  type: 'link';
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  notification?: boolean;
  locked?: boolean;
  newWindow?: boolean;
  isActive?: (pathname: string) => boolean;
  isSubItem?: boolean;
  show?: boolean;
  hasPermission?: boolean;
  onClick?: () => void;
  /**
   * Set true for items whose pages operate on location-scoped resources
   * (flows, agents, rules, contacts, dispatches, channels, templates, …).
   * When the user has selected "All locations" (no active location), the
   * sidebar hides these items to prevent creating things that need a
   * location. Non-scoped infra (connections, memory, locations itself,
   * platform admin, etc.) always shows.
   */
  requiresLocation?: boolean;
};

export const ApSidebarItem = (item: SidebarItemType) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { state } = useSidebar();
  const isLinkActive =
    location.pathname.startsWith(item.to) || item.isActive?.(location.pathname);
  const isCollapsed = state === 'collapsed';

  const handleClick = () => {
    if (item.locked) return;
    if (item.onClick) {
      item.onClick();
      return;
    }
    navigate(item.to);
  };

  const button = (
    <SidebarMenuButton
      className={cn(
        { 'bg-sidebar-accent hover:bg-sidebar-accent!': isLinkActive && !item.locked },
        { 'opacity-50 cursor-not-allowed': item.locked },
      )}
      onClick={handleClick}
    >
      {item.icon && <item.icon className="size-4" />}
      {!isCollapsed && <span className="text-sm">{item.label}</span>}
      {!isCollapsed && item.locked && (
        <LockKeyhole className="size-3.5! ml-auto" />
      )}
      {item.notification && !item.locked && (
        <Dot
          variant="destructive"
          className="absolute right-1 top-2 transform -translate-y-1/2 size-2 rounded-full"
        />
      )}
    </SidebarMenuButton>
  );

  return (
    <SidebarMenuItem>
      {item.locked ? (
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent side="right">
            <p className="text-xs">Upgrade your plan to access {item.label}</p>
          </TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
    </SidebarMenuItem>
  );
};
