// Wird vor allen Unit-Tests geladen (npm run test:unit, --import). Viele Tests erwarten deutsche Texte, die Vorgabe
// der Anwendung ist Englisch. Eine von außen gesetzte Sprache bleibt bestehen.
process.env.DEFAULT_LANGUAGE ??= 'de'

// Die Konfiguration verlangt ein echtes PAYLOAD_SECRET (Issue #358). Tests, die sie laden, bekommen einen Testwert.
process.env.PAYLOAD_SECRET ??= 'unit-test-secret-not-for-production-use'
