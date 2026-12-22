# Ziele Runde 2

Drei Ziele, jedes mit 100 Punkten. Zwei Prüfer bewerten unabhängig: Claude (baut) und Neon 4 High (prüft).
**Fertig ist die Runde, wenn beide jedem Ziel mindestens 90 geben und alle K.-o.-Kriterien erfüllt sind.**

Der Vergleichsmaßstab ist das Genre „futuristischer Hochgeschwindigkeits-Gleiter auf einer Arcade-Konsole der frühen 2000er“, nicht ein bestimmtes Spiel. Keelburn bleibt ein eigenes Werk: Wird etwas einer bekannten Vorlage zu ähnlich, ist das ein Fehler und kein Pluspunkt.

Prüfbilder: `node scripts/score-look.mjs` erzeugt immer dieselben Ansichten nach `.shots/score/`.

Maßgeblich für den Look sind zwei Bilder, die der Nutzer am 22.12. geschickt hat: ein Gleiter von oben und eine Rennszene mit HUD. Sie geben Stimmung, Aufbau und Farben vor, werden aber nicht nachgezeichnet. Aus den Bildern übernehmen wir keine Startnummer und keine Schriftzüge.

## A. Gleiter

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| A1 | Ein zusammenhängender Rumpf mit fest angesetzten Triebwerksgondeln | Füllgrad der Silhouette in ihrem Rechteck: Heck ≥ 0,50 (gemessen ohne Heckflossen, Nutzerwunsch), oben ≥ 0,45; keine losen Teile, zwischen Rumpf und Gondeln am Heck kein Durchblick, keine Triebwerke an Streben | 15 |
| A2 | Breit und flach, sieht im Stand schnell aus | Breite zu Höhe 2,4 bis 3,6 (gemessen ohne Heckflossen, Nutzerwunsch); Länge zu Breite 1,4 bis 2,1; Urteil | 15 |
| A3 | Lackierung mit Charakter: große kantige Farbflächen in Orange, Navy und Weiß, Metall an Kanten und Triebwerken, Paneelfugen, Beschriftung | Mittlere Sättigung der Lackflächen ≥ 0,45; sichtbare Glanzlichter; Urteil | 15 |
| A4 | Heckansicht mit Wucht | Zwei große runde Hauptdüsen, streng symmetrisch; kleine Zusatzdüsen nur paarweise gespiegelt; Urteil bei Gas und Boost | 15 |
| A5 | Auf einen Blick lesbar | Bei 96 px Breite erkennt man vorn, hinten und Rolllage | 10 |
| A6 | Blindtest: ein Prüfer ohne Vorwissen ordnet das Bild dem Genre zu | Nennt futuristischen Hochgeschwindigkeits-Gleiter, nicht Podrennen oder Wipeout | 10 |
| A7 | Handwerk | Keine Löcher, kein Flackern, saubere Kanten, bewegliche Teile | 10 |
| A8 | Nah an der Idee des Nutzers | Mittige Glaskanzel, zwei kräftige Gondeln, Bugflossen, dunkler Mechanikrücken: Urteil neben dem Bild des Nutzers | 10 |
| K.-o. | Eigenständig | Form, Farben, Nummer und Name sind mit keinem bekannten Fahrzeug zu verwechseln, nichts aus dem Bild abgezeichnet | – |

## B. Welt

Gemessen als Mittel über 12 feste Kamerapunkte.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| B1 | Blaue Stunde und Neon | Dunkle Pixel (Helligkeit < 0,25) 30 bis 70 %; leuchtend und gesättigt ≥ 6 %; Himmel als Verlauf von Schieferblau zu warmem Horizont erkennbar | 10 |
| B2 | Farbwelt | Magenta/Violett, Cyan/Blau und Warm je ≥ 12 % der gesättigten Pixel | 10 |
| B3 | Man fährt durch die Stadt, nicht an ihr vorbei | Freier Himmel ≤ 45 % der oberen Bildhälfte; Bauten auf beiden Seiten der Fahrbahn an ≥ 9 von 12 Punkten. Liegt die Fahrbahn auf der Seite, zählt statt der Himmelsseite, was über ihr steht | 15 |
| B4 | Schichten und Bewegung | Hochstraßen in der oberen Bildhälfte (≥ 3 %) an 2 bis 5 von 12 Punkten, nie mehr als zwei Straßen zugleich (Nutzerwunsch: weniger Straßen); ≥ 4 Arten Bewegung | 15 |
| B5 | Tempo | ≥ 8 nahe Objekte pro Sekunde bei 1000 km/h; Urteil | 10 |
| B6 | Strecke bleibt lesbar | Fahrbahnrand gegen Umgebung: Kontrast ≥ 3:1; Kurven ≥ 1,2 s vorher erkennbar | 15 |
| B7 | Geschlossener Eindruck | Urteil: Gleiter, Strecke, Stadt und HUD wirken aus einem Guss | 10 |
| B8 | Nah an der Idee des Nutzers | Glasbanden mit Pfeilen, Lichtleisten am Bandenfuß, nasser Asphalt, Lichtbögen, HUD mit Rahmen, Energiesegmenten, Boost-Anzeige und Streckenkarte: Urteil neben dem Bild des Nutzers | 15 |
| K.-o. | Eigenständig | Keine nachgebaute Strecke, Stadt oder Beschilderung, keine echten Marken | – |

## C. Leistung

Messrechner: Intel UHD 630, i5-9500. Canvas 1920x1080, `node scripts/perf.mjs`, ohne Bildtakt-Limit, eine ganze Autopilot-Runde. Interne Auflösung mindestens 1344x756 (70 %), sonst gilt die Messung nicht. Die Gegner sind ein Lasttest: volle Fahrphysik, eigene Steuerung und Darstellung, dicht um die Kamera.

Rechenzeit heißt Spielcode plus Zeit auf der Grafikkarte je Bild, beides addiert. Das ist strenger als die Wirklichkeit, weil beides gleichzeitig läuft. Der reine Abstand zweier Bilder taugt ohne Bildtakt nur für den Durchschnitt: Chrome staut dann Bilder, und das Warten sieht wie ein Ruckler aus. Ob wirklich etwas ruckelt, zeigt der Lauf mit Bildtakt (`--vsync`). Nichts anderes darf den Rechner währenddessen belasten.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| C1 | Solo über 100 fps | Durchschnitt ≥ 100 fps in jedem Zwölftel der Strecke | 30 |
| C2 | Solo gleichmäßig | Rechenzeit p99 ≤ 14 ms | 10 |
| C3 | 19 Gegner nie unter 30 fps | Kein Bild mit mehr als 33,3 ms Rechenzeit; mit Bildtakt kein verpasstes Bild in der ganzen Runde | 30 |
| C4 | 19 Gegner flüssig | Durchschnitt ≥ 60 fps | 10 |
| C5 | Spiellogik für 20 Gleiter | ≤ 1,5 ms pro Bild bei 60 fps | 10 |
| C6 | Keine Müllhalde | Kein Speicherwachstum durch die Spielschleife, kein GC-Hänger | 5 |
| C7 | Kein Hänger beim Start | Erstes bewegtes Bild bis Sekunde 2: kein Bild über 50 ms | 5 |

Teilpunkte: linear bis zur Hälfte des Zielwerts, darunter null.
