# Schrift Inter

`inter-latin-variable.woff2` ist die Schrift Inter (variabel, Gewichte 100 bis 900), Teilmenge `latin` der Google-Fonts-Ausgabe von Inter (Unicode-Bereiche U+0000-00FF und weitere, siehe `fonts.googleapis.com/css2?family=Inter:wght@100..900`, Dateiversion v21). Sie enthält die deutschen Umlaute und das ß.

Lizenz: SIL Open Font License 1.1, Text in `Inter-OFL.txt` (Copyright The Inter Project Authors, https://github.com/rsms/inter). Die Lizenz erlaubt das Weitergeben mit dem Lizenztext.

Eingebunden in `src/lib/fonts.ts` über `next/font/local`. Next.js liefert die Datei selbst aus, im Betrieb und in der Entwicklung gibt es keinen Abruf bei Google.

Andere Zeichen als `latin` (zum Beispiel Kyrillisch oder Griechisch) fallen auf die Ersatzschrift (`system-ui`) zurück. Wer sie braucht, ergänzt die passende Teilmenge als zweite Datei in `fonts.ts`.
