import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  // Metadaten immer im Kopf ausliefern (#437): Nachgereicht in den Rumpf übersieht ein Crawler ohne JavaScript ein `noindex`
  htmlLimitedBots: /.*/,
  // exceljs zur Laufzeit aus node_modules laden statt bündeln: sein `unzipper` verweist auf das nicht installierte
  // AWS-SDK (nur für Lesen aus S3, das wir nicht nutzen), damit scheitert sonst der Build (#431)
  serverExternalPackages: ['exceljs'],
  reactCompiler: false,
  // Turbopack configuration to avoid webpack/turbopack mismatch warning
  turbopack: {
    // Add any turbopack-specific configuration here if needed
  },
}

export default withPayload(nextConfig)
