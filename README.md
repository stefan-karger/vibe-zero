# Keelburn

![Der Gleiter Limelight in der Rolle über Saltglass, unter Leuchtbögen](docs/keelburn.jpg)

**Im Browser spielen: https://stefan-karger.github.io/keelburn-play/**

Anti-Grav-Racer im Browser: 1000 km/h Reisetempo, Wandfahrt, Rolle über Kopf, ein weiter Sprung über einen tiefen Platz, mitten durch eine Megacity zur blauen Stunde. Der Boost zieht seine Energie aus demselben Vorrat, den auch jede Bandenberührung kostet.

Prototyp mit einer Strecke, einem Gleiter und freiem Fahren. Kein Menü, keine Gegner, keine Musik.

Keelburn ist ein eigenständiges Spiel. Name, Gleiter, Strecke, Welt und Grafik sind eigene Entwürfe, Strecke und Stadt entstehen zur Laufzeit im Code, die Detailtexturen des Gleiters backt ein eigenes Blender-Skript. Es gibt keine fremden Assets.

## Starten

Voraussetzung: Node 24 oder neuer und ein Browser mit WebGL 2.

```sh
npm install
npm run dev
```

Danach http://localhost:5188 öffnen. `npm run build` legt eine statische Fassung in `dist/` ab, die auf jedem Webserver läuft.

## Steuerung

| Aktion | Tastatur | Gamepad (Xbox-Belegung) |
| --- | --- | --- |
| Gas | W oder ↑ | A oder RT |
| Bremse, in der Luft gleiten | S oder ↓ | B oder LT |
| Lenken | A/D oder ←/→ | linker Stick, Steuerkreuz |
| Seitenschub | Q/E | LB/RB |
| Drift, in der Luft schneller sinken | Shift oder Q+E | Y oder LB+RB |
| Boost | Leertaste | X |
| Zum Startpunkt | R | Menütaste |

### Fahrtipps

- Seitenschub in Kurvenrichtung verengt den Bogen, dagegen öffnet er ihn.
- Drift dreht am stärksten, rutscht aber und kostet Tempo.
- Tempo über 1000 km/h baut sich nur langsam ab. Kurze Boosts vor langen Geraden lohnen sich am meisten.
- Grüne Felder laden Energie, gelbe Pfeile geben Schub ohne Kosten.
- Der Sprung klappt ab etwa 750 km/h. Harte Landungen kosten Tempo, Gleiten macht sie weicher.
- Die Pfeile auf den Glasbanden zeigen in Fahrtrichtung. Ohne Bande markiert nur eine orange Kante den Abgrund.

Wer von der Strecke fällt oder keine Energie mehr hat, steht nach einer Sekunde wieder am Start. Die Bestzeit bleibt im Browser gespeichert.

## Strecke und Gleiter

**Saltglass Barrage** ist ein Rundkurs von rund 12 km durch die Megacity Saltglass: Boulevard zwischen Hochhäusern, Querfahrt an der Hauswand einer engen Häuserschlucht, Rolle durch Lichtringe, Sprung über einen tiefen Platz, ein Vollkreis um die Arkologie, Abfahrt zwischen Hochhäusern, Halbröhre und die Schilderwand vor dem Ziel. Eine Runde dauert gut 40 Sekunden.

**Limelight**, Startnummer 73, ist ein ausgewogener Allrounder in Orange, Navy und Weiß: Glaskanzel in der Mitte, zwei runde Haupttriebwerke, Bugflossen und Bremsklappen, die sich beim Fahren bewegen.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/track/` | Streckendefinition, B-Spline, Abfragen wie „welche Fläche liegt unter diesem Punkt“ |
| `src/sim/` | Fahrphysik, Fahrwerte, Autopilot. Ohne Rendering, deterministisch, 120 Ticks pro Sekunde |
| `src/render/` | Fahrbahn, Gleiter, Kamera, Effekte, Bildpipeline, Qualitätsregler; die Stadt liegt in `env/` |
| `src/game/` | Eingabe, gewölbtes HUD mit Streckenkarte, Lasttest mit Gegnern |
| `scripts/` | Telemetrie, Leistungsmessung, Bewertung von Gleiter und Stadt, Browsertest |
| `tools/blender/` | Backt die Detailtexturen des Gleiters, nur zum Ändern nötig |
| `docs/GOALS.md` | Messbare Ziele für Gleiter, Welt und Leistung |
| `docs/ZURUECKGESTELLT.md` | Bekannte Schwächen, die bewusst offen bleiben, mit Aufwand und Begründung |
| `dev/` | Ansichtsseiten für Gleiter und Umgebung |

### Fahrphysik

Am Boden hält ein Magnetfeld den Gleiter an der Fläche. Tempo und Nase liegen in der Tangentialebene, die Flächennormale wird in jedem Tick mitgeführt, deshalb kosten Wandfahrt und Rolle kein Tempo. Die Haftung dreht das Tempo in Richtung Nase, mit einer Obergrenze für die Querbeschleunigung: Im Boost trägt es den Gleiter weiter nach außen. In der Luft gilt ein Wurf mit einstellbarer Schwerkraft.

Alle Stellschrauben stehen in `src/sim/params.ts`. Nach einer Änderung zeigt `node scripts/telemetry.ts` Rundenzeiten, Beschleunigung, Bandenkontakte und das Tempofenster des Sprungs.

### Bild und Leistung

Die Szene wird in ein HDR-Ziel gerechnet, daraus entsteht in vier Stufen das Leuchten, und ein letzter Durchgang macht Kantenglättung, Tempo-Unschärfe und Farbumsetzung zusammen. Materialien geben lineares HDR aus: Alles ab Helligkeit 1 glüht. Dunst wird pro Eckpunkt gerechnet, die Stadt ist in wenige große Netze gebündelt, Gegner werden instanziert und in drei Detailstufen gezeichnet.

Beim Start sammelt `env/glow.ts` das Licht aller Schilder, Masten und Bögen entlang der Strecke in einer kleinen Tafel. Daraus spiegelt der nasse Asphalt, was wirklich dort steht, und `env/light.ts` leitet daraus ab, wie hell und in welcher Farbe der Gleiter an jeder Stelle beleuchtet wird.

`?rivals=19` startet den Lasttest: 19 weitere Gleiter mit voller Fahrphysik und eigener Steuerung, die sich um den Spieler halten. Berührungen untereinander gibt es noch nicht.

Der Rückspiegel ist eine zweite Kamera in ein kleines Bild. Er nimmt 30-mal pro Sekunde auf, nie in zwei Bildern hintereinander, und die Anzeige legt ihn auf dieselbe Wölbung wie Zahlen und Karte. `?spiegel=0` schaltet ihn ab.

### Veröffentlichen

Dieses Repo ist privat, GitHub Pages braucht beim jetzigen Tarif aber ein öffentliches. Deshalb liegt das fertig gebaute Spiel ohne Quellcode in [keelburn-play](https://github.com/stefan-karger/keelburn-play). `node scripts/publish.mjs` baut und zeigt, was sich ändern würde, mit `--push` geht es online.

### Eine Strecke ändern

`src/track/layout.ts` enthält Kontrollpunkte mit Position, Rollwinkel, Breite und Wölbung. Zonen (Ladestreifen, Schubplatten, Lücken, offene Kanten) hängen am Index der Kontrollpunkte. `node scripts/plot-track.ts` zeichnet Grundriss, Höhe und Krümmung nach `.shots/track.svg`.

## Prüfen

```sh
npm test                      # Physik, Strecke, Qualitätsregler
npm run build                 # Typprüfung und Produktions-Build
node scripts/telemetry.ts     # Fahrwerte headless
node scripts/e2e.mjs          # echte Tastendrücke in Chrome, braucht wie alles Folgende laufendes npm run dev
node scripts/perf.mjs --rivals 0,19 --level 4   # Leistung über eine Runde, --vsync zählt verpasste Bilder, --boost zündet
node scripts/score-ship.mjs   # Form und Lack des Gleiters gegen docs/GOALS.md
node scripts/score-world.mjs  # Stadt und Strecke gegen docs/GOALS.md
```

Nützliche URL-Parameter: `?auto` fährt mit Autopilot, `?auto=calm` ohne Boost, `?auto&skip=20&freeze` spult 20 Sekunden vor und hält das Bild an.

## Grenzen des Prototyps

- Kein Ton, keine Touch-Steuerung.
- Gegner gibt es nur als Lasttest, ohne Berührungen, Platzierung und Angriffe.
- Beim Start wählt das Spiel die Auflösung passend zu Grafikchip und Bildschirm. Auf einer Intel UHD 630 sind das 85 % von 1080p. Gemessen über eine ganze Runde ohne Bildtakt: allein im Schnitt 122 fps, mit 19 Gegnern 110 fps, in keinem Zwölftel der Strecke unter 100 fps. Mit Bildtakt fiel dabei kein Bild aus. Ohne Rückspiegel (`?spiegel=0`) sind es 5 bis 9 fps mehr.
