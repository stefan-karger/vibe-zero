# Vibe Zero

![Der Gleiter Limelight in der Rolle über Saltglass, unter Leuchtbögen](docs/vibe-zero.jpg)

### ▶ [Im Browser spielen](https://stefan-karger.github.io/vibe-zero/)

Mit 1000 km/h durch eine Neon-Megacity zur blauen Stunde: Wandfahrt, Rolle über Kopf, ein weiter Sprung über einen tiefen Platz. Der Boost zieht seine Energie aus demselben Vorrat, den auch jede Bandenberührung kostet. Ist er leer, ist die Fahrt vorbei, mit einem Knall.

Ein Prototyp mit einer Strecke und einem Gleiter, als Rennen gegen 19 Gegner oder in freier Fahrt, gebaut mit [Three.js](https://threejs.org). Kein Menü: Gas geben und los. Am besten in einem Desktop-Browser mit Tastatur oder Gamepad.

![Vier Augenblicke einer Runde: Boost auf dem Boulevard, Sprung, Zufahrt zur Arkologie, Schräglage um die Arkologie](docs/fahrt.jpg)

## Steuerung

| Aktion | Tastatur | Gamepad (Xbox-Belegung) |
| --- | --- | --- |
| Gas | W oder ↑ | A oder RT |
| Bremse, in der Luft gleiten | S oder ↓ | B oder LT |
| Lenken | A/D oder ←/→ | linker Stick, Steuerkreuz |
| Seitenschub | Q/E | LB/RB |
| Drift, in der Luft schneller sinken | Shift oder Q+E | Y oder LB+RB |
| Boost | Leertaste | X |
| Neu starten | R | Menütaste |

- Seitenschub in Kurvenrichtung verengt den Bogen, dagegen öffnet er ihn.
- Drift dreht am stärksten, rutscht aber und kostet Tempo.
- Tempo über 1000 km/h baut sich nur langsam ab. Kurze Boosts vor langen Geraden lohnen sich am meisten.
- Grüne Felder laden Energie, gelbe Pfeile geben Schub ohne Kosten.
- Der Sprung klappt ab etwa 750 km/h. Harte Landungen kosten Tempo, Gleiten macht sie weicher.
- Unter einem Viertel der Energie warnen Anzeige und Gleiter in Bernstein, unter einem Zehntel in Rot.

Die Bestzeit bleibt im Browser gespeichert.

### Das Rennen

Das Feld steht schon in der Startaufstellung, du bist Letzter von 20. Dein erstes Gas schaltet die Ampel am Tor ein: Drei Lampenpaare zünden von außen nach innen, bei Grün geht es über drei Runden.

- Für die Gegner gelten dieselbe Fahrphysik und dieselben Regeln wie für dich. Sie warten nicht und holen nicht künstlich auf.
- Gleiter stoßen aneinander. Ein Rempler kostet beide etwas Energie und wenig Tempo; wer dabei Seitenschub in Richtung des anderen gibt, teilt mehr aus und steckt weniger ein.
- Dicht hinter einem anderen zieht dich der Windschatten mit, dann färbt sich die Tempoanzeige und das Wort „Windschatten“ erscheint. Die Gegner nutzen ihn auch.
- Wer neben die Strecke stürzt, kommt hinter dem Sprung mit weniger Tempo und Energie zurück. Wer keine Energie mehr hat, scheidet aus.
- Links und rechts (auch am Gamepad) wählen in der Aufstellung und im Ziel zwischen freier Fahrt, Leicht, Mittel und Schwer. Das Spiel merkt sich die Wahl.

| Klasse | Bester Gegner über drei Runden | Passt zu |
| --- | --- | --- |
| Leicht | rund 2:14 | ersten Rennen, ein paar Bandenberührungen sind drin |
| Mittel | rund 2:03 | sauberer Linie und einigen Boosts je Runde |
| Schwer | rund 1:53 | allen, die den Boost ständig im Griff haben |

Jeder Gegner hat seinen eigenen Stil: Vesper und Kestrel fahren sauber, Onyx und Rook drängeln und rempeln, Quill und Ilex hängen sich in den Windschatten, Tamsin und Halma halten Abstand, Sable und Juno sind schnell, aber machen Fehler. Tagesform und Startplätze werden jedes Mal neu ausgelost.

### Unscharf oder ruckelig?

Das Spiel wählt beim Start die feinste Auflösung, die der Grafikchip flüssig schafft, auf 4K-Bildschirmen bis zu echten 3840 × 2160. Reicht die Leistung nicht, rechnet es gröber und schärft nach.

- **Laptop mit zwei Grafikchips:** Chrome und Edge nehmen unter Windows meist den sparsamen. Unter „Einstellungen › System › Bildschirm › Grafik“ den Browser auf „Hohe Leistung“ stellen und neu starten.
- **Was passiert gerade?** [`?info`](https://stefan-karger.github.io/vibe-zero/?info) hinter der Adresse zeigt Bildschirm, gerechnete Auflösung, Bildrate und Grafikchip.

## Die Strecke: Saltglass Barrage

[![Plan von Stadt und Strecke mit allen Gebäuden, Straßen und den acht Abschnitten](docs/stadtplan.webp)](docs/stadtplan.webp)

Ein Rundkurs von rund 12 km durch die Megacity Saltglass, eine Runde dauert gut 40 Sekunden. Der Plan entsteht aus denselben Daten wie die Stadt im Spiel: Jedes Haus, jede Straße und jede Zone steht dort, wo man vorbeifährt.

## Der Gleiter: Limelight

![Der Gleiter Limelight in sechs Ansichten: vorn schräg, hinten schräg, Seite, oben, vorn, hinten](docs/gleiter.jpg)

Startnummer 25, ein ausgewogener Allrounder in Weiß, Schwarz und Blau mit roten Akzenten: eine Spitze, Glaskanzel in der Mitte, zwei runde Haupttriebwerke und Bremsklappen, die sich beim Fahren bewegen.

## Selbst bauen

Voraussetzung: Node 24 oder neuer und ein Browser mit WebGL 2.

```sh
npm install
npm run dev      # http://localhost:5188
npm run build    # statische Fassung in dist/, läuft auf jedem Webserver
```

| Pfad | Inhalt |
| --- | --- |
| `src/track/` | Streckendefinition, B-Spline, Abfragen wie „welche Fläche liegt unter diesem Punkt“ |
| `src/sim/` | Fahrphysik, Fahrwerte, Ideallinie, Fahrer, Rennregeln. Ohne Rendering, deterministisch, 120 Ticks pro Sekunde |
| `src/render/` | Fahrbahn, Gleiter, Kamera, Effekte, Bildpipeline, Qualitätsregler; die Stadt liegt in `env/` |
| `src/game/` | Eingabe, gewölbte Anzeige mit Streckenkarte, Energiewarnung, das Feld der Gegner |
| `scripts/` | Telemetrie, Leistungsmessung, Bewertung von Gleiter und Stadt, Browsertest, Bilder für diese Seite |
| `tools/blender/` | Backt die Detailtexturen des Gleiters, nur zum Ändern nötig |
| `dev/` | Ansichtsseiten für Gleiter und Umgebung |
| `docs/` | [Messbare Ziele](docs/GOALS.md) und [bekannte Schwächen](docs/ZURUECKGESTELLT.md) |

<details>
<summary><b>Wie es funktioniert</b></summary>

**Fahrphysik.** Am Boden hält ein Magnetfeld den Gleiter an der Fläche. Tempo und Nase liegen in der Tangentialebene, die Flächennormale wird in jedem Tick mitgeführt, deshalb kosten Wandfahrt und Rolle kein Tempo. Die Haftung dreht das Tempo in Richtung Nase, mit einer Obergrenze für die Querbeschleunigung: Im Boost trägt es den Gleiter weiter nach außen. In der Luft gilt ein Wurf mit einstellbarer Schwerkraft. Alle Stellschrauben stehen in `src/sim/params.ts`.

**Gegner.** Beim Laden rechnet `src/sim/racing-line.ts` in rund 40 ms eine Ideallinie aus: möglichst wenig Krümmung und kurzer Weg, über alle Schubplatten, dazu eine zweite über die Ladestreifen. `src/sim/driver.ts` folgt ihr mit denselben Eingaben, die auch ein Mensch hat: Lenkung, Seitenschub, Gas und Boost. Er zündet, wenn die Bahn frei ist und der letzte Schub verbraucht, und holt sich Energie, sobald ein Ladestreifen genug bringt. `src/sim/traffic.ts` sind seine Augen: 20-mal je Sekunde wählt er unter 17 Spuren neben der Ideallinie die freieste, weicht aus, überholt oder geht vom Gas, wenn alles dicht ist.

`src/game/drivers.ts` beschreibt Fahrstile und Klassen. Sie ändern nur Entscheidungen, etwa Abstand, Angriffslust und Boost-Pausen, nie die Physik. Fehler macht `src/sim/nerves.ts`: verreißen, zu früh bremsen, vor einer Kurve zünden.

**Berührungen.** `src/sim/contact.ts` behandelt alle Gleiter als Kapseln in Streckenkoordinaten, also auf der Hauswand und in der Röhre genauso wie auf der Geraden. Stöße, Energieverlust und Windschatten gelten für alle gleich, der Spieler ist nur einer von 20.

**Bild.** Die Szene wird in ein HDR-Ziel gerechnet, daraus entsteht in vier Stufen das Leuchten, und ein letzter Durchgang macht Kantenglättung, Tempo-Unschärfe und Farbumsetzung zusammen. Materialien geben lineares HDR aus: Alles ab Helligkeit 1 glüht. Dunst wird pro Eckpunkt gerechnet, die Stadt ist in wenige große Netze gebündelt.

**Licht.** Beim Start sammelt `env/glow.ts` das Licht aller Schilder, Masten und Bögen entlang der Strecke in einer kleinen Tafel. Daraus spiegelt der nasse Asphalt, was wirklich dort steht, und `env/light.ts` leitet daraus ab, wie hell und in welcher Farbe der Gleiter an jeder Stelle beleuchtet wird.

**Rückspiegel.** Eine zweite Kamera nimmt 30-mal pro Sekunde in ein kleines Bild auf, nie in zwei Bildern hintereinander. `?spiegel=0` schaltet ihn ab.

**Eine Strecke ändern.** `src/track/layout.ts` enthält Kontrollpunkte mit Position, Rollwinkel, Breite und Wölbung. Zonen (Ladestreifen, Schubplatten, Lücken, offene Kanten) hängen am Index der Kontrollpunkte. `node scripts/plot-track.ts` zeichnet Grundriss, Höhe und Krümmung nach `.shots/track.svg`.

</details>

<details>
<summary><b>Prüfen und messen</b></summary>

```sh
npm test                      # Physik, Strecke, Fahrer, Klassen, Berührungen, Rennregeln, Qualitätsregler, Energiewarnung
npm run build                 # Typprüfung und Produktions-Build
node scripts/telemetry.ts     # Fahrwerte ohne Browser
node scripts/e2e.mjs          # echte Tastendrücke in Chrome, braucht wie alles Folgende laufendes npm run dev
node scripts/e2e-race.mjs     # ein Rennen von der Ampel bis ins Ziel
node scripts/perf.mjs --rivals 0,19 --level 2   # Leistung über eine Runde, --vsync zählt verpasste Bilder, --boost zündet
node scripts/score-ship.mjs   # Form und Lack des Gleiters gegen docs/GOALS.md
node scripts/score-world.mjs  # Stadt und Strecke gegen docs/GOALS.md
node scripts/pictures.mjs     # alle Bilder dieser Seite, braucht zusätzlich ImageMagick
```

Nützliche URL-Parameter: `?auto` fährt die Ideallinie vor, `?auto=calm` folgt nur der Mitte und dient zum Messen, `?auto&skip=20&freeze` spult 20 Sekunden vor und hält das Bild an, `?klasse=hard` legt die Klasse fest (`easy`, `medium`, `hard`, `solo`), `?rivals=7` ändert die Zahl der Gegner, mit `?auto` sind es sonst keine.

</details>

## Grenzen des Prototyps

- Kein Ton, keine Touch-Steuerung.
- Auf einer Intel UHD 630 rechnet das Spiel mit rund 85 % von 1080p. Über eine ganze Runde ohne Bildtakt gemessen: allein im Schnitt rund 117 fps, mit 19 Gegnern rund 100 fps.

## Rechte

Vibe Zero ist ein eigenständiges Spiel. Name, Gleiter, Strecke, Welt und Grafik sind eigene Entwürfe, Strecke und Stadt entstehen zur Laufzeit im Code, es gibt keine fremden Bilder oder Modelle. Es besteht keine Verbindung zu anderen Spielen oder Herstellern.

Der Quellcode ist zum Ansehen öffentlich, eine Lizenz zur Weiterverwendung gibt es nicht: Alle Rechte vorbehalten. Three.js steht unter der MIT-Lizenz, siehe [lizenzen.txt](public/lizenzen.txt).
