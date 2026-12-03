'use client'

import React from 'react'
import { Link } from '@payloadcms/ui'
import { usePathname } from 'next/navigation'

/** Menüpunkt wie in Payloads Menü: der aktive Punkt ist ein Block mit Marke, alle anderen sind Links. */
export const NavItem: React.FC<{ href: string; id: string; children: React.ReactNode }> = ({ href, id, children }) => {
  const pathname = usePathname()
  const active = pathname === href || pathname.startsWith(`${href}/`)
  const label = (
    <>
      {active && <div className="nav__link-indicator" />}
      <span className="nav__link-label">{children}</span>
    </>
  )
  return pathname === href ? (
    <div className="nav__link" id={id}>{label}</div>
  ) : (
    <Link className="nav__link" href={href} id={id} prefetch={false}>{label}</Link>
  )
}
