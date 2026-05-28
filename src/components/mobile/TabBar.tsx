'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LucideIcon } from 'lucide-react'

export interface TabItem {
  href: string
  label: string
  icon: LucideIcon
}

interface TabBarProps {
  items: TabItem[]
  theme?: 'student' | 'parent'
}

export default function TabBar({ items, theme = 'student' }: TabBarProps) {
  const pathname = usePathname() || ''
  const activeColor = theme === 'student' ? 'text-student' : 'text-parent'
  return (
    <nav className="sticky bottom-0 max-w-md mx-auto bg-white/95 backdrop-blur border-t border-n-200 flex items-stretch">
      {items.map(item => {
        const active = pathname === item.href || pathname.startsWith(item.href + '/')
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex-1 flex flex-col items-center justify-center py-2.5 gap-0.5 ${
              active ? activeColor : 'text-n-500'
            }`}
          >
            <Icon size={20} strokeWidth={active ? 2.25 : 1.75} />
            <span className="text-[10.5px] font-medium">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
