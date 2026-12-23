# Ziele

Woran sich das Spiel messen lässt. Jedes Thema hat 100 Punkte, zwei Prüfungen laufen unabhängig voneinander. **Ein Thema ist fertig, wenn beide mindestens 90 Punkte ergeben und kein K.-o.-Kriterium verletzt ist.** Wo es geht, misst ein Skript, der Rest ist Urteil anhand fester Prüfbilder.

Vergleichsmaßstab ist ein Genre, der futuristische Hochgeschwindigkeits-Gleiter auf einer Arcade-Konsole der frühen 2000er, und kein bestimmtes Spiel. Vibe Zero ist ein eigenes Werk: Wird etwas einer bekannten Vorlage zu ähnlich, ist das ein Fehler und kein Pluspunkt.

## A. Gleiter

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| A1 | Ein zusammenhängender Rumpf mit fest angesetzten Triebwerksgondeln | Füllgrad der Silhouette in ihrem Rechteck: Heck ≥ 0,50 (gemessen ohne Heckflossen), oben ≥ 0,45; keine losen Teile, zwischen Rumpf und Gondeln am Heck kein Durchblick, keine Triebwerke an Streben | 15 |
| A2 | Breit und flach, sieht im Stand schnell aus | Breite zu Höhe 2,4 bis 3,6 (gemessen ohne Heckflossen); Länge zu Breite 1,4 bis 2,1; Urteil | 15 |
| A3 | Lackierung mit Charakter: große kantige Farbflächen, Metall an Kanten und Triebwerken, Paneelfugen, Startnummer | Farbanteile nach F1; sichtbare Glanzlichter; Urteil | 15 |
| A4 | Heckansicht mit Wucht | Zwei große runde Hauptdüsen, streng symmetrisch; kleine Zusatzdüsen nur paarweise gespiegelt; Urteil bei Gas und Boost | 15 |
| A5 | Auf einen Blick lesbar | Bei 96 px Breite erkennt man vorn, hinten und Rolllage | 10 |
| A6 | Blindtest: Eine Person ohne Vorwissen ordnet das Bild dem Genre zu | Nennt einen futuristischen Hochgeschwindigkeits-Gleiter, kein bestimmtes Spiel | 10 |
| A7 | Handwerk | Keine Löcher, kein Flackern, saubere Kanten, bewegliche Teile | 10 |
| A8 | Nah am Entwurf | Vorn eine gerade Schneide, keine Gabel, mittige Glaskanzel, zwei kräftige Gondeln, dunkler Mechanikrücken | 10 |
| K.-o. | Eigenständig | Form, Farben, Nummer und Name sind mit keinem bekannten Fahrzeug zu verwechseln, nichts abgezeichnet | – |

## B. Welt

Gemessen als Mittel über 12 feste Kamerapunkte.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| B1 | Blaue Stunde und Neon | Dunkle Pixel (Helligkeit < 0,25) 30 bis 70 %; leuchtend und gesättigt ≥ 6 %; Himmel als Verlauf von Schieferblau zu warmem Horizont erkennbar | 10 |
| B2 | Farbwelt | Magenta/Violett, Cyan/Blau und Warm je ≥ 12 % der gesättigten Pixel | 10 |
| B3 | Man fährt durch die Stadt, nicht an ihr vorbei | Freier Himmel ≤ 45 % der oberen Bildhälfte; Bauten auf beiden Seiten der Fahrbahn an ≥ 9 von 12 Punkten. Liegt die Fahrbahn auf der Seite, zählt statt der Himmelsseite, was über ihr steht | 15 |
| B4 | Schichten und Bewegung | Hochstraßen in der oberen Bildhälfte (≥ 3 %) an 2 bis 5 von 12 Punkten, nie mehr als zwei Straßen zugleich; ≥ 4 Arten Bewegung | 15 |
| B5 | Tempo | ≥ 8 nahe Objekte pro Sekunde bei 1000 km/h; Urteil | 10 |
| B6 | Strecke bleibt lesbar | Fahrbahnrand gegen Umgebung: Kontrast ≥ 3:1; Kurven ≥ 1,2 s vorher erkennbar | 15 |
| B7 | Geschlossener Eindruck | Urteil: Gleiter, Strecke, Stadt und HUD wirken aus einem Guss | 10 |
| B8 | Nah am Entwurf | Glasbanden mit Pfeilen, Lichtleisten am Bandenfuß, nasser Asphalt, Lichtbögen, HUD mit Rahmen, Energiesegmenten, Boost-Anzeige und Streckenkarte | 15 |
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

## D. Warnung bei wenig Energie

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| D1 | Sticht sofort ins Auge | Ab 25 % Restenergie an zwei Stellen zugleich sichtbar: in der Anzeige und am Gleiter. Jemand ohne Vorwissen nennt sie im Einzelbild am Pulsgipfel als Erstes oder Zweites; im Pulstal bleibt sie lesbar | 25 |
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

## F. Lackierung in Weiß, Schwarz, Blau und Rot

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| F1 | Farbverteilung | Anteil an den lackierten Flächen, ohne Glas, Carbon, Metall und Düsen: Weiß 30 bis 45 %, Schwarz 25 bis 40 %, Blau 18 bis 30 %, Rot 3 bis 8 %; kein Orange. Gemessen von `score-ship.mjs` | 20 |
| F2 | Haltung eines Langstrecken-Rennwagens | Große klare Flächen Weiß gegen Schwarz, Blau in kantigen Feldern, Rot nur als Akzent | 20 |
| F3 | Lesbar bei Tempo | Hebt sich an 12 Streckenpunkten von Fahrbahn und Himmel ab; bei 96 px erkennt man vorn, hinten und Rolllage | 15 |
| F4 | Handwerk | Saubere Kanten, kein Flimmern, Klarlack, Carbon und Metall unterscheidbar | 15 |
| F5 | Aus einem Guss | Kartenmarke, Tastenhilfe und Symbol passen zu den neuen Farben; weißer Lack überstrahlt nicht | 10 |
| F6 | Gegner unterscheidbar | Kein Gegner sieht dem Spieler ähnlich | 10 |
| F7 | Eigenständig im Blindtest | Niemand nennt ein bekanntes Spielfahrzeug | 10 |
| K.-o. | Keine Marken | Keine Logos, Schriftzüge oder Streifenfolgen eines Herstellers, die drei Farben nie als schräge Dreiergruppe nebeneinander, kein Pixelmosaik | – |

## G. Rennen

Bildrate als K.-o. für alle Rennthemen: höchstens 3 % weniger als die letzte Version mit `?rivals=19` bei gleicher Auflösung, im Wechsel gemessen; mit Bildtakt kein durch das Spiel verpasstes Bild; Spiellogik für 20 Gleiter höchstens 0,25 ms je Bild.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| G1 | Fairer Start | Ampel klar lesbar, höchstens 4 s, niemand bewegt sich vor Grün, eigener Entwurf | 20 |
| G2 | Regeln stimmen | Platzierung, Runden, Zieleinlauf und Zeiten auf die Tausendstel, Ausgeschiedene hinten; mit Tests ohne Browser belegt | 20 |
| G3 | Keine Tricks | Gegner fahren mit derselben Physik; ein Sturz kostet Zeit, Tempo und Energie, die Pause zählt zur Rundenzeit | 15 |
| G4 | Anzeige | Platz und Runde sofort lesbar, Ergebnis verständlich, Gegner auf der Karte, nichts überladen | 20 |
| G5 | Ablauf ohne Menü | Laden, Gas, Rennen, Ergebnis, R; freie Fahrt bleibt mit einem Tastendruck erreichbar | 15 |
| G6 | Sauberer Neustart | Nichts bleibt aus dem vorigen Rennen stehen, keine Fehler (`node scripts/e2e-race.mjs`) | 10 |
| K.-o. | Kein Gummiband | Kein Gegner richtet sein Tempo nach dem Spieler oder wird versetzt, außer nach eigenem Sturz | – |

## H. Fahrkönnen der Gegner

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| H1 | Schnell | Fliegende Runde des besten Fahrers allein ≤ 39,5 s (mit dem alten Autopiloten 41,3 s) | 25 |
| H2 | Sauber | Zehn Runden ohne Sturz, höchstens eine Bandenberührung je Runde, Energie nie unter 8; auch mit versetzter Spur und bei anderem Tempo | 20 |
| H3 | Boost und Laden sinnvoll | Gezündet nur auf freier Bahn; Ladestreifen, wenn Energie fehlt | 20 |
| H4 | Sieht natürlich aus | Weiche Linien, kein Zittern; Seitenschub nie kürzer als 0,3 s | 20 |
| H5 | Gleiche Regeln | Gleiche Physik, gleiche Kosten, nur Eingaben wie ein Mensch | 15 |

## I. Aufeinander reagieren

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| I1 | Kein Durchfahren | Tiefste Überdeckung zweier Gleiter ≤ 0,3 m und kürzer als 0,1 s, auch im Boost, in der Röhre, an der Hauswand und in der Luft | 20 |
| I2 | Faire Berührungen | Links wie rechts gleich, kein Kleben, kein Katapult, kein Dauerschaden; ein Stoß kostet höchstens 8 % Tempo | 20 |
| I3 | Vorbeikommen | Steht oder kriecht jemand im Weg, fahren mindestens 95 % vorbei; Schnellere überholen Langsamere | 20 |
| I4 | Windschatten | Spürbar, erkennbar, nicht übermächtig; allein auf der Strecke bleibt die Physik bitgleich | 15 |
| I5 | Start ohne Massenunfall | In fünf Läufen kommt das Feld geordnet durch die erste Kurve, niemand scheidet dort aus | 15 |
| I6 | Rempler sichtbar | Blitz, Funken, Ruck an Kamera und Gleiter, nicht aufdringlich | 10 |

## J. Fahrstile und Klassen

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| J1 | Stile unterscheidbar | Zeiten, Boosts, Stöße, Fehler und Windschatten je Stil über mindestens zehn Rennen messbar verschieden; nicht immer derselbe Sieger, Bessere öfter vorn | 25 |
| J2 | Klassen passen | Zeiten des besten Gegners mindestens 5 s auseinander; ein simulierter Neuling kommt in Leicht aufs Podest, ein starker Fahrer hat in Schwer zu kämpfen | 25 |
| J3 | Spannend ohne Tricks | Platz 1 bis 10 nach drei Runden innerhalb von 10 s, kein Gummiband | 20 |
| J4 | Erkennbar | Namen und Farben im Ergebnis und dezent im Rennen, keine echten Personen oder Marken | 15 |
| J5 | Bedienung ohne Menü | Wahl mit Tastatur und Gamepad, bleibt gespeichert, README erklärt sie | 15 |

## K. Smartphone

K.-o.: Am Rechner bleibt alles gleich, kein Drehzwang, nichts fehlt am Handy.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| P1.1 | Hochkant | `score-phone.mjs`: von 360×640 bis 430×860 und auf dem Tablet ragt nichts hinaus, nichts überlappt, waagerecht mindestens 60 Grad | 35 |
| P1.2 | Quer | Dasselbe von 640×300 bis 932×400, Aussparungen für Kamera und Wischleiste frei | 30 |
| P1.3 | Lesbar | Kein Text unter 10 Pixeln, Platz und Tempo mindestens 22 | 20 |
| P1.4 | Drehen in der Fahrt | Passt in weniger als 0,5 s, das Rennen läuft weiter | 15 |
| P2.1 | Fahrbar | `e2e-touch.mjs`: eine Runde nur mit Fingern ohne Sturz unter 50 s; Seitenschub, Drift, Bremse, Boost beim Lenken, Neustart und Klasse nachgewiesen | 30 |
| P2.2 | Erkennung | Handy zeigt Touch, Rechner Tasten; die zuletzt benutzte Eingabe gewinnt | 25 |
| P2.3 | Daumentauglich | Felder mindestens 48 Pixel, Boost mindestens 72, dazwischen mindestens 12; Gleiter und Fahrbahnmitte frei | 20 |
| P2.4 | Browser stört nicht | Kein Scrollen, Zoomen, Markieren; nach Anruf oder Tabwechsel hängt nichts | 15 |
| P2.5 | Passt zum Look | Linien und Sechsecke statt Kästen, in einem Satz erklärt | 10 |
| P3.1 | Flüssig | Dreifache Pixeldichte, Prozessor vierfach gebremst, 19 Gegner, hochkant und quer: Median 60 Bilder/s, p95 ≤ 25 ms | 45 |
| P3.2 | Ohne Zusatzaufwand | Die Felder kosten je Bild keine Layout-Arbeit, der Rechner bleibt gleich schnell | 20 |
| P3.3 | Robust | Verlorene Grafik, Tabwechsel, Adressleiste, fehlendes Vollbild, fehlende HDR-Formate | 20 |
| P3.4 | Startbildschirm | Symbol, Vollbild ohne Browserleiste, README erklärt es | 15 |
