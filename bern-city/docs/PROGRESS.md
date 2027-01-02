# Stand 2.1.2027
| Bereich | Stand |
|---|---|
| Engine, Wetter, Tageslicht, Ton | vorhanden |
| Tscharnergut aus swisstopo- und OSM-Daten, etwa 1.1 x 1.0 km | vorhanden, Details fehlen |
| Startgebäude: Wohnung, Treppenhaus, Lift, Tiefgarage, Rampe | vorhanden |
| Figur, acht Passanten, 36 Animationen | vorhanden |
| Autos, Tram 8, Bus 25 und 27, Verkehr, Passanten, Ampeln | vorhanden |
| Einstieg 07:30, Ziele, freies Spiel | vorhanden |
| Ein- und Aussteigen mit Abbruch, Wand, Hang, Beifahrerseite | vorhanden, nur Kombi |
| Handy mit Karte, Navigation, Fahrplan, Auto, Wetter, Uhr, Kamera | vorhanden |
| Speichern und Laden | vorhanden |
| Auslieferung in Paketen | vorhanden |
| Wirtschaft, Jobs, Kontakte, weitere Quartiere | nicht begonnen |

## Überarbeitung `fixes`
Nach einer unabhängigen Durchsicht: Rückspiegel, Bäume und Sträucher, grosser Spielplatz, Dächer, Gesichter und Kleidung der Figuren, Hände, Räder und Lack der Autos, Licht in Wohnung und Tiefgarage, Lift mit Taste E, festgefahrenes Auto, Speichern in Lift und Tram, Anzeigen auf dem Handy, Dreiecke auf dem Handy. Einzelheiten und offene Punkte: `handoff/fixes.md`, `KNOWN_ISSUES.md`.

Ergebnisse: `TEST_RESULTS.md`. Mängel: `KNOWN_ISSUES.md`. Nächste Schritte: `DEVELOPMENT_PLAN.md`.

## Wichtige Entscheide
- Ein- und Aussteigen wird aus den Ankern des Autos gerechnet (Kurven und IK), nicht als fertige Animation abgespielt. So passt es bei Hang, Wand und Zustand der Tür.
- Navigation nutzt dieselben Fahrspuren wie der Verkehr; Einbahnen gelten dadurch von selbst.
- `site.json` des Pakets interior bestimmt das Startgebäude (`handoff/00-ENTSCHEID-b485.md`).
