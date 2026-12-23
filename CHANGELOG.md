# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [SemVer](https://semver.org/lang/de/).

## [0.7.0] - 2026-12-23

Vibe Zero hat Musik.

### Neu

- „Neon Velocity“ läuft zur Fahrt und wiederholt sich ohne hörbaren Bruch. Das Stück lädt nach dem ersten Start nebenher und setzt ein, sobald es da ist.
- M schaltet die Musik aus und wieder ein, am Touchscreen das Lautsprecher-Symbol. Der Browser merkt sich die Wahl, ausgeschaltet wird nichts geladen.
- Im verdeckten Tab ist Ruhe, danach geht das Stück an derselben Stelle weiter.
- Browsertest für die Musik (`scripts/e2e-music.mjs`).

## [0.6.1] - 2026-12-23

### Geändert

- Der eigene Gleiter hat vorn eine kantige, gerade Schneide statt der Spitze. Die Gegner behalten ihre spitze Nase.

## [0.6.0] - 2026-12-23

Vibe Zero läuft jetzt auch auf Smartphone und Tablet.

### Neu

- Steuerung mit den Fingern: Lenken und Seitenschub links mit einem Schieber, der unter dem Daumen entsteht, rechts Boost, Bremse und Drift. Gas gibt der Gleiter nach „Start“ selbst.
- Das Spiel erkennt, womit gesteuert wird. Berührt jemand den Bildschirm, erscheinen die Felder, beim Tastendruck verschwinden sie, auch mitten in der Fahrt.
- Eigene Anordnungen für hochkant und quer. Hochkant liegt das ganze Bild oben und das Bedienfeld darunter, die Kamera sieht weiter, damit die Strecke zu erkennen bleibt. Drehen geht jederzeit.
- Aussparungen für Kamera und Wischleiste bleiben frei.
- Vollbild auf Knopfdruck, wo der Browser es erlaubt. Vom Startbildschirm läuft das Spiel ohne Browserleiste und mit eigenem Symbol.
- Mit Gamepad nennt die Hilfe im Stand dessen Tasten.
- Browsertest nur mit Fingern (`scripts/e2e-touch.mjs`), Prüfung der Anzeigen auf elf Bildschirmgrößen (`scripts/score-phone.mjs`), Leistungsmessung mit nachgestelltem Handy (`perf.mjs --phone`).

### Geändert

- Handys rechnen höchstens zwei Bildpunkte je Punkt und Richtung und bei 120 Hz jedes zweite Bild. Das hält sie kühl und die Bildrate gleichmäßig.
- Kann eine Grafikkarte das sparsame HDR-Format nicht, nimmt das Spiel ein anderes, statt schwarz zu bleiben.
- Nimmt das System dem Spiel die Grafik weg, wartet es und macht danach weiter.
- Ganz ohne 3D-Grafik erscheint ein Hinweis statt einer schwarzen Seite.
- README neu geschrieben: erst spielen, dann Technik, mit Bildern vom Rennen und vom Handy.

### Behoben

- Nach einem Rennen blieb die Platzspalte der Ergebnisliste in der freien Fahrt stehen.

## [0.5.0] - 2026-12-23

### Neu

- Rennen gegen 19 Gegner über drei Runden: Startaufstellung, Platz und Runde in der Anzeige, Gegner auf der Streckenkarte, Zieleinlauf auf die Tausendstel und Ergebnisliste. Für alle gelten dieselbe Fahrphysik und dieselben Regeln, niemand wird künstlich herangeholt.
- Startampel am Tor und in der Anzeige: Drei Lampenpaare zünden von außen nach innen, bei Grün geht es los.
- Links und rechts wählen in der Aufstellung und im Ziel zwischen freier Fahrt, Leicht, Mittel und Schwer. Die Wahl bleibt gespeichert. Im Ziel fährt der Autopilot weiter, R startet neu.
- Nach einem Sturz geht es im Rennen hinter dem Sprung weiter, mit weniger Tempo und Energie. Ohne Energie ist das Rennen vorbei.
- Die Gegner fahren eine berechnete Ideallinie mit Seitenschub, zünden den Boost auf freier Bahn und laden auf den grünen Feldern nach. Allein schaffen sie fliegend rund 35 Sekunden, ohne die Bande zu berühren. `?auto` zeigt es.
- Gleiter fahren nicht mehr durcheinander hindurch: Rempler mit Blitz, Funken und Ruck, für alle nach denselben Regeln. Seitenschub in den Nachbarn macht sie stärker.
- Windschatten: dicht hinter einem anderen bis zu 6 % mehr Spitze, zu sehen an Tempoanzeige und Luftstreifen.
- Die Gegner schauen sich um, weichen aus, überholen und halten Abstand, wenn kein Platz ist. Wem die Energie ausgeht, der explodiert sichtbar.
- 19 Fahrer mit Namen und fünf Fahrstilen: sauber, drängelnd, im Windschatten lauernd, vorsichtig, schnell mit Fehlern. Tagesform und Startplätze sind jedes Mal anders.
- Unter dem Platz steht, wer vor dir fährt und wie weit, in der Farbe seines Punkts auf der Karte.
- Browsertest für den ganzen Ablauf (`node scripts/e2e-race.mjs`).

## [0.4.1] - 2026-12-23

### Behoben

- Auf 4K-Bildschirmen war das Bild weich. Das Spiel nutzt jetzt bei jeder Skalierung bis zu echten 3840 × 2160 Bildpunkten, vorher waren es bei 200 % höchstens drei Viertel davon je Richtung.
- Fiel die Messung beim Laden zu schlecht aus, blieb die Auflösung für immer niedrig. Jetzt probiert das Spiel im Stand die nächstfeinere Stufe.
- Reicht die Leistung nicht für die volle Auflösung, schärft das Spiel nach. Das kostet keine messbare Zeit.
- Leuchten, Tempostreifen und Funken sehen bei jeder Auflösung gleich stark aus.

### Neu

- `?info` hinter der Adresse zeigt Bildschirm, gerechnete Auflösung, Bildrate und Grafikchip.

## [0.4.0] - 2026-12-23

Das Spiel heißt jetzt **Vibe Zero** (bis 0.3.0 Keelburn) und läuft unter https://stefan-karger.github.io/vibe-zero/. Alte Bestzeiten bleiben erhalten.

### Neu

- Warnung bei wenig Energie: Unter 25 % leuchten Schild, Energieleiste und Visierbogen in Bernstein, unter 10 % in Rot, weich pulsierend. Am Gleiter ziehen Schwebelicht, Positionslampen und Düsenmantel mit.
- Explosion, wenn die Energie auf 0 fällt: Blitz, Druckwelle, Glutball, Trümmer in Lackfarben. Die Kamera gleitet aus, nach knapp zwei Sekunden geht es am Start weiter.
- Stadt- und Streckenplan aus den echten Spieldaten (`node scripts/plot-city.ts`), alle Bilder fürs README per Skript (`node scripts/pictures.mjs`).
- Der Browsertest verliert die letzte Energie an der Bande und prüft Warnung, Explosion und Neustart.

### Geändert

- Der Gleiter hat vorn nur noch eine Spitze statt der Gabel und trägt Weiß, Schwarz und Blau mit roten Akzenten und die Startnummer 25.
- VIBE ZERO steht am Start- und Zieltor, an den Häusern stehen nur noch Ortsnamen, auf dem Gleiter nur noch die Nummer.
- Kartenmarke und Symbol in den neuen Farben.
- Die erste große Meldung im Rennen kostet kein langsames Bild mehr, sie wird beim Start vorbereitet.
- Die Bildrate liegt trotz der neuen Effekte gleichauf mit 0.3.0 (Intel UHD 630: rund 117 fps allein, rund 100 mit 19 Gegnern).
- Der Quellcode ist öffentlich. Jede neue Version geht über GitHub Actions direkt aus diesem Repo online.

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
