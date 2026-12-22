# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [SemVer](https://semver.org/lang/de/).

## [Unveröffentlicht]

## [0.2.0] - 2026-12-22

Neuer Look und deutlich mehr Bilder pro Sekunde.

### Neu

- Gleiter „Limelight“ mit Glaskanzel, zwei runden Haupttriebwerken, Bugflossen und beweglichen Klappen. Er ersetzt „Diapason“.
- Megacity Saltglass zur blauen Stunde: Hochstraßen mit Verkehr, Lichtbögen über der Strecke, Bildflächen, ein eigenes Wahrzeichen je Abschnitt. Sie ersetzt die Hafenstadt.
- Fahrbahn aus nassem Asphalt mit Neon-Spiegelungen, Glasbanden mit Pfeilen und Lichtleisten.
- HUD mit Energiesegmenten, Boost-Anzeige und Streckenkarte.
- Lasttest mit bis zu 40 Gegnern (`?rivals=19`).
- Messbare Ziele in `docs/GOALS.md` und Skripte, die sie prüfen.

### Geändert

- Eigene Bildpipeline: ein HDR-Ziel, Leuchten in vier Stufen, ein gemeinsamer letzter Durchgang.
- Fahrbahn mit einem Bruchteil der Dreiecke, in Abschnitten, die einzeln ausgeblendet werden.
- Alle Netze und Texturen liegen vor dem Losfahren auf der Grafikkarte, dadurch ruckelt auch die erste Runde nicht.
- Auf einer Intel UHD 630 im Schnitt 154 fps bei 85 % von 1080p, vorher 71 fps bei 55 %.
- Funken an der Bande und beim Boost rechnet die Grafikkarte selbst. Nachgeladene Punkte ließen das Bild vorher kurz nach dem letzten Funken hängen.
- Die Stufe der Auflösung wird beim Start zuverlässiger gewählt und danach nicht mehr überschritten.
- `tests/city.test.ts` prüft ohne Browser, dass in der Stadt nichts schwebt, sich nichts durchdringt und Fahrbahnen, Schilder und Bögen Abstand halten.

## [0.1.0] - 2026-12-22

Erster spielbarer Prototyp.

### Neu

- Fahrphysik mit festem Takt: magnetische Haftung an Wand und Decke, Lenkung, Seitenschub, Drift, Boost auf Kosten der Energie, Sprung mit Gleiten und Sinken, Banden mit Abprall und Schaden.
- Strecke „Saltglass Barrage“, rund 12 km, mit Ladestreifen, Schubplatten, Wandfahrt, Rolle, Sprung und Halbröhre.
- Gleiter „Diapason“ mit beweglichen Klappen und Triebwerken, die auf Gas und Boost reagieren.
- Prozedurale Hafenstadt in der Dämmerung.
- Fester Knopf „Zum Start“ (Taste R), Rundenzeiten mit gespeicherter Bestzeit.
- Tastatur und Gamepad.
- Automatische Anpassung der Auflösung an die Bildrate.
- Autopilot, Telemetrie, Streckenplot und Browsertest für die Entwicklung.
