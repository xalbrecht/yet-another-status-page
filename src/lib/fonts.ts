import localFont from 'next/font/local'

/**
 * Inter, Teilmenge „latin“, als Datei im Repository (Issue #354). Next.js liefert sie selbst aus, es gibt keinen Abruf bei
 * Google in Entwicklung, Test und Bau. Herkunft und Lizenz: `src/assets/fonts/README.md`.
 */
export const inter = localFont({
  src: '../assets/fonts/inter-latin-variable.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter',
})
