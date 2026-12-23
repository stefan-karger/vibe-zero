# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [SemVer](https://semver.org/lang/de/).

## [0.3.0] - 2026-12-23

Die Kritikpunkte aus der Bewertung von 0.2.0, einzeln umgesetzt und einzeln abgenommen.

### Neu

- Der nasse Asphalt spiegelt die Lichter, die wirklich an der Strecke stehen, statt eines erfundenen Musters.
- Das Licht auf dem Gleiter passt sich an: dunkler unter Überbauung und in der Halbröhre, ein zarter Schimmer an kräftigen Schildern.
- Rückspiegel in der Anzeige, dazu eine leicht gewölbte Anzeige ohne dunkle Kästen. `?spiegel=0` schaltet ihn ab.
- Der Boost zündet spürbar: Der Gleiter reißt der Kamera davon, das Sichtfeld weitet sich, Luftstriche werden lang und blauweiß.
- Bremsklappen und rotes Bremslicht am Gleiter, aufrechte Heckflossen.
- Enge Häuserschlucht an der Stelle, an der die Strecke auf der Seite liegt.
- `node scripts/perf.mjs --boost` misst mit zündendem Autopiloten, `node scripts/start.mjs --vsync` den Start im Normalbetrieb.
- `node scripts/publish.mjs --push` stellt das gebaute Spiel online: https://stefan-karger.github.io/keelburn-play/

### Geändert

- Stadt nach Plan: zehn Bauarten in 21 Varianten, nie zwei gleiche Nachbarn, alle Häuser und Masten lotrecht, nichts durchdringt sich.
- Straßennetz mit Sinn: ein Stadtring, eine Autobahn, zwei echte Anschlüsse statt vieler Hochstraßen ohne Ziel.
- Schilder mit eigenen Zeichen und mehr Abstand.
- Heck mit zwei Hauptdüsen und klarem Trapez, Düsenstrahlen mit schmalem hellem Kern.
- Klarlack, Carbon und Metall sind klar unterscheidbar, der Schriftzug KEELBURN ist auf beiden Seiten vollständig lesbar, Streifenkanten und Fugen sind ruhig.
- Spiegelungen und Nassflecken auf der Fahrbahn haben weiche Ränder, Funken verblassen dicht vor der Kamera.
- Das Spiel läuft auch, wenn der Browser den Speicher sperrt. Die Bestzeit gilt dann nur bis zum Neuladen.
- Mehr Bild kostet Tempo: Auf einer Intel UHD 630 im Schnitt 122 fps statt 154, mit 19 Gegnern 110 statt 144. Der Start dauert rund 0,7 s länger.

### Entfernt

- Knopf „Zum Start“ in der Anzeige. Die Taste R bleibt.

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
