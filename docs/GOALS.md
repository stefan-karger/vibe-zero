# Ziele Runde 2

Drei Ziele, jedes mit 100 Punkten. Zwei Prüfer bewerten unabhängig: Claude (baut) und Neon 4 High (prüft).
**Fertig ist die Runde, wenn beide jedem Ziel mindestens 90 geben und alle K.-o.-Kriterien erfüllt sind.**

Der Vergleichsmaßstab ist das Genre „futuristischer Hochgeschwindigkeits-Gleiter auf einer Arcade-Konsole der frühen 2000er“, nicht ein bestimmtes Spiel. Vibe Zero bleibt ein eigenes Werk: Wird etwas einer bekannten Vorlage zu ähnlich, ist das ein Fehler und kein Pluspunkt.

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

# Ziele Runde 4

Fünf Themen mit je 100 Punkten, bewertet wie bisher von zwei Prüfern. Jedes Thema ist ein eigener Block: planen, bauen, prüfen, nachbessern, abnehmen, committen. **Abgenommen ist ein Block, wenn beide mindestens 90 geben und kein K.-o.-Kriterium verletzt ist.** Fahrphysik und Strecke bleiben unverändert.

## D. Warnung bei wenig Energie

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| D1 | Sticht sofort ins Auge | Ab 25 % Restenergie an zwei Stellen zugleich sichtbar: in der Anzeige und am Gleiter. Ein Prüfer ohne Vorwissen nennt sie im Einzelbild am Pulsgipfel als Erstes oder Zweites; im Pulstal bleibt sie lesbar | 25 |
| D2 | Eindeutig | Sagt, was fehlt. Auseinanderzuhalten in vier Vergleichsbildern: Vollbremsung, harter Bandentreffer, 20 % Energie, 8 % Energie beim Bremsen | 15 |
| D3 | Steigert sich | Unter 10 % deutlich dringender als bei 25 % | 10 |
| D4 | Stört nicht beim Fahren | Fahrbahn und nächste Kurve bleiben frei lesbar; weicher Puls bis 2,2 Hz, kein großflächiges Rot | 15 |
| D5 | Kommt und geht sauber | Endet beim Laden sofort, flackert nicht an der Schwelle, nach dem Neustart weg | 10 |
| D6 | Aus einem Guss | Formen und Farben der vorhandenen Anzeige, kein Aufkleber | 15 |
| D7 | Leistung | Kein zusätzlicher Zeichenaufruf, ohne Warnung keine zusätzliche Arbeit, kein messbarer Rückgang in `perf.mjs` | 10 |

## E. Explosion bei leerer Energie

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| E1 | Sofort als Explosion des Gleiters erkennbar | Schon im Bild nach 0,08 s; der Gleiter ist danach weg | 20 |
| E2 | Wucht in Phasen | Blitz, Druckwelle, Trümmer und Glut klingen nacheinander ab, geprüft an Bildern nach 0,08, 0,35 und 0,9 s | 20 |
| E3 | Passt zur Neon-Welt | Farben und Machart der übrigen Effekte, Licht fällt auf die Fahrbahn | 15 |
| E4 | Kamera und Ablauf | Kamera gleitet aus, Abblende frühestens nach 1,25 s, nach höchstens 2 s wieder am Start, R geht jederzeit | 15 |
| E5 | Sauberer Neustart | Nichts bleibt zurück, der Gleiter ist vollständig | 10 |
| E6 | Leistung | Shader vorab geladen, beim ersten Auslösen mit Bildtakt kein verpasstes Bild, ohne Explosion unsichtbar und kostenlos | 10 |
| E7 | Nur, wenn die Energie auf 0 fällt | Ein Sturz von der Strecke bleibt wie bisher; ein Test löst sie über echte Bandenschäden aus | 10 |

## F. Umbenennung in Vibe Zero

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| F1 | Überall der neue Name | Der alte Name steht nur noch im Changelog und dort, wo alte Bestzeiten übernommen werden; auch Beschreibungen und Symbol passen | 25 |
| F2 | Schriftzüge in Stadt und auf dem Gleiter | Jede Stelle bewusst entschieden, vollständig lesbar, nichts abgeschnitten | 25 |
| F3 | Neue Adresse | Repo `vibe-zero`, Spiel unter `/vibe-zero/`, die alte Adresse führt dorthin | 20 |
| F4 | Bestzeit bleibt | Wer schon gefahren ist, behält sie | 10 |
| F5 | Eigene Wortmarke | Aufrecht und eckig wie die übrigen Schilder; nichts Kursives, Geteiltes oder Metallisches, das einem bekannten Logo ähnelt | 10 |
| F6 | Nichts kaputt | Typprüfung, Tests, Browsertest, alle Prüfskripte laufen | 10 |

## G. Lackierung in Weiß, Schwarz, Blau und Rot

Maßgeblich sind drei Fotos echter Rennwagen, die der Nutzer am 23.12. geschickt hat. Sie geben Farben und Haltung vor, nicht Zeichen und Muster.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| G1 | Farbverteilung | Anteil an den lackierten Flächen, ohne Glas, Carbon, Metall und Düsen: Weiß 30 bis 45 %, Schwarz 25 bis 40 %, Blau 18 bis 30 %, Rot 3 bis 8 %; kein Orange mehr (Nutzerwunsch: viel Schwarz, mehr Blau). Gemessen von `score-ship.mjs`, ersetzt dort die Sättigung aus A3 | 20 |
| G2 | Haltung der Vorlagen | Große klare Flächen Weiß gegen Schwarz, Blau in kantigen Feldern, Rot nur als Akzent: Urteil neben den Fotos | 20 |
| G3 | Lesbar bei Tempo | Hebt sich an 12 Streckenpunkten von Fahrbahn und Himmel ab; bei 96 px erkennt man vorn, hinten und Rolllage | 15 |
| G4 | Handwerk | Saubere Kanten, kein Flimmern, Klarlack, Carbon und Metall unterscheidbar | 15 |
| G5 | Aus einem Guss | Kartenmarke, Tastenhilfe und Symbol passen zu den neuen Farben; weißer Lack überstrahlt nicht | 10 |
| G6 | Gegner unterscheidbar | Kein Gegner sieht dem Spieler ähnlich | 10 |
| G7 | Eigenständig im Blindtest | Kein Prüfer nennt ein bekanntes Spielfahrzeug | 10 |
| K.-o. | Keine Marken | Keine Logos, Schriftzüge oder Streifenfolgen eines Herstellers, die drei Farben nie als schräge Dreiergruppe nebeneinander, kein Pixelmosaik | – |

## H. README und öffentliches Repo

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| H1 | Erster Bildschirm überzeugt | Name, Bild und Link zum Spielen ohne Scrollen | 15 |
| H2 | Stadt- und Streckenplan | Strecke, Häuser, Straßen und Abschnitte, per Skript aus dem echten Stand erzeugt, bei Seitenbreite lesbar | 20 |
| H3 | Gleiter rundum | Mindestens vier Ansichten in einem Bild, aktuelle Lackierung | 20 |
| H4 | Text | Stimmt mit dem Stand überein, kurz, für Außenstehende verständlich, alle Links gehen | 20 |
| H5 | Bereit für die Öffentlichkeit | Keine internen Notizen, die Fremde verwirren, Rechte klar benannt | 15 |
| H6 | Lädt schnell | Alle Bilder zusammen höchstens 3 MB | 10 |
| K.-o. | Nichts Privates | Keine privaten Angaben in Dateien und Verlauf | – |
