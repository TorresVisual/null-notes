import type { ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from './ui/dropdown-menu'

interface MoreMenuProps {
  label: string
  children: ReactNode
}

export function MoreMenu({ label, children }: MoreMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="settings-panel-close course-more" aria-label={label} title={label}>
        <MoreHorizontal size={16} />
      </DropdownMenuTrigger>
      {/* Above the dialog overlay, which sits at z-100. */}
      <DropdownMenuContent align="end" className="context-menu z-[110]">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
