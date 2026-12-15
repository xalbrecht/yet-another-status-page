/* THIS FILE WAS GENERATED AUTOMATICALLY BY PAYLOAD. */
/* DO NOT MODIFY IT BECAUSE IT COULD BE REWRITTEN AT ANY TIME. */
import config from '@payload-config'
import '@payloadcms/next/css'
import type { ServerFunctionClient } from 'payload'
import { handleServerFunctions, RootLayout } from '@payloadcms/next/layouts'
import React from 'react'

import { getAdminDictionary } from '@/lib/i18n/admin'
import { AdminTextProvider } from '@/lib/i18n/admin-client'
import { DemoBanner } from '@/components/admin/DemoBanner'
import { DemoLoginNotice } from '@/components/admin/DemoLoginNotice'
import { EnvironmentBar, TickerBar } from '@/components/ticker/TickerBar'

import { importMap } from './admin/importMap.js'
import './custom.scss'

type Args = {
  children: React.ReactNode
}

const serverFunction: ServerFunctionClient = async function (args) {
  'use server'
  return handleServerFunctions({
    ...args,
    config,
    importMap,
  })
}

const Layout = ({ children }: Args) => (
  <AdminTextProvider dictionary={getAdminDictionary()}>
    <DemoBanner />
    <DemoLoginNotice />
    <RootLayout config={config} importMap={importMap} serverFunction={serverFunction}>
      <EnvironmentBar admin />
      <TickerBar page="admin" />
      {children}
    </RootLayout>
  </AdminTextProvider>
)

export default Layout
