# Keelburn

![Der Gleiter Diapason in der Kaikurve der Strecke Saltglass Barrage](docs/keelburn.jpg)

Anti-Grav-Racer im Browser: 1000 km/h Reisetempo, Wandfahrt, Rolle über Kopf, ein Sprung über ein Hafenbecken. Der Boost zieht seine Energie aus demselben Vorrat, den auch jede Bandenberührung kostet.

Prototyp mit einer Strecke, einem Gleiter und freiem Fahren. Kein Menü, keine Gegner, keine Musik.

Keelburn ist ein eigenständiges Spiel. Name, Gleiter, Strecke, Welt und Grafik sind eigene Entwürfe, alle Modelle und Texturen entstehen zur Laufzeit im Code. Es gibt keine fremden Assets.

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
| Zum Startpunkt | R oder Knopf oben rechts | Menütaste |

### Fahrtipps

- Seitenschub in Kurvenrichtung verengt den Bogen, dagegen öffnet er ihn.
- Drift dreht am stärksten, rutscht aber und kostet Tempo.
- Tempo über 1000 km/h baut sich nur langsam ab. Kurze Boosts vor langen Geraden lohnen sich am meisten.
- Hellgrüne Streifen laden Energie, orange Winkel geben Schub ohne Kosten.
- Der Sprung klappt ab etwa 750 km/h. Harte Landungen kosten Tempo, Gleiten macht sie weicher.
- Links ist die Bande rot, rechts grün, wie Backbord und Steuerbord. Das hilft über Kopf.

Wer von der Strecke fällt oder keine Energie mehr hat, steht nach einer Sekunde wieder am Start. Die Bestzeit bleibt im Browser gespeichert.

## Strecke und Gleiter

**Saltglass Barrage** ist ein Rundkurs von rund 12 km um ein Gezeitenkraftwerk in der Dämmerung: Wellenbrecher, Fahrt an der senkrechten Staumauer, Rolle über der Schleuse, Sprung über das Hafenbecken, ein Vollkreis um den Destillenturm, Abfahrt, Überlaufrinne als Halbröhre und die Hafenschikane. Eine Runde dauert gut 40 Sekunden.

**Diapason** (französisch für Stimmgabel) ist ein ausgewogener Allrounder mit zwei langen Zinken und zwei Ringtriebwerken.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `src/track/` | Streckendefinition, B-Spline, Abfragen wie „welche Fläche liegt unter diesem Punkt“ |
| `src/sim/` | Fahrphysik, Fahrwerte, Autopilot. Ohne Rendering, deterministisch, 120 Ticks pro Sekunde |
| `src/render/` | Fahrbahn, Umgebung, Gleiter, Kamera, Effekte, Qualitätsregler |
| `src/game/` | Eingabe und HUD |
| `scripts/` | Telemetrie, Streckenplot, Screenshots, Browsertest |
| `dev/` | Ansichtsseiten für Gleiter und Umgebung |

### Fahrphysik

Am Boden hält ein Magnetfeld den Gleiter an der Fläche. Tempo und Nase liegen in der Tangentialebene, die Flächennormale wird in jedem Tick mitgeführt, deshalb kosten Wandfahrt und Rolle kein Tempo. Die Haftung dreht das Tempo in Richtung Nase, mit einer Obergrenze für die Querbeschleunigung: Im Boost trägt es den Gleiter weiter nach außen. In der Luft gilt ein Wurf mit einstellbarer Schwerkraft.

Alle Stellschrauben stehen in `src/sim/params.ts`. Nach einer Änderung zeigt `node scripts/telemetry.ts` Rundenzeiten, Beschleunigung, Bandenkontakte und das Tempofenster des Sprungs.

### Eine Strecke ändern

`src/track/layout.ts` enthält Kontrollpunkte mit Position, Rollwinkel, Breite und Wölbung. Zonen (Ladestreifen, Schubplatten, Lücken, offene Kanten) hängen am Index der Kontrollpunkte. `node scripts/plot-track.ts` zeichnet Grundriss, Höhe und Krümmung nach `.shots/track.svg`.

## Prüfen

```sh
npm test                      # Physik, Strecke, Qualitätsregler
npm run build                 # Typprüfung und Produktions-Build
node scripts/telemetry.ts     # Fahrwerte headless
node scripts/e2e.mjs          # echte Tastendrücke in Chrome, braucht laufendes npm run dev
```

Nützliche URL-Parameter: `?auto` fährt mit Autopilot, `?auto=calm` ohne Boost, `?auto&skip=20&freeze` spult 20 Sekunden vor und hält das Bild an.

## Grenzen des Prototyps

- Kein Ton, keine Touch-Steuerung.
- Angriffe gegen andere Fahrzeuge fehlen, weil es keine Gegner gibt.
- Beim Start wählt das Spiel die Qualitätsstufe passend zu Grafikchip und Bildschirm. Auf einer Intel UHD 630 heißt das für 60 fps in 1080p etwa 55 bis 70 % Auflösung (`node scripts/bench.mjs` misst es nach).
