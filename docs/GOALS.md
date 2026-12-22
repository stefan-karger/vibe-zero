# Ziele Runde 2

Drei Ziele, jedes mit 100 Punkten. Zwei Prüfer bewerten unabhängig: Claude (baut) und Neon 4 High (prüft).
**Fertig ist die Runde, wenn beide jedem Ziel mindestens 90 geben und alle K.-o.-Kriterien erfüllt sind.**

Der Vergleichsmaßstab ist das Genre „futuristischer Hochgeschwindigkeits-Gleiter auf einer Arcade-Konsole der frühen 2000er“, nicht ein bestimmtes Spiel. Keelburn bleibt ein eigenes Werk: Wird etwas einer bekannten Vorlage zu ähnlich, ist das ein Fehler und kein Pluspunkt.

Prüfbilder: `node scripts/score-look.mjs` erzeugt immer dieselben Ansichten nach `.shots/score/`.

## A. Gleiter

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| A1 | Ein geschlossener Rumpf, keine Triebwerke an Auslegern | Füllgrad der Silhouette in ihrem Rechteck: Heck ≥ 0,60, oben ≥ 0,58; keine Lücke, durch die man hindurchsieht | 20 |
| A2 | Bullig und flach, sieht im Stand schnell aus | Breite zu Höhe 2,6 bis 3,6; Länge zu Breite 1,5 bis 2,1; Urteil | 15 |
| A3 | Lack statt Technik: glänzend, kräftige Farben, klare Farbflächen | Mittlere Sättigung des Rumpfs ≥ 0,45; sichtbare Glanzlichter; Urteil | 15 |
| A4 | Heckansicht mit Wucht: mehrere Düsen, in den Rumpf eingelassen, symmetrisch angeordnet und paarweise gleich groß (Vorgabe des Nutzers) | ≥ 3 Düsen im Rumpfumriss, links und rechts gespiegelt; Urteil bei Gas und Boost | 15 |
| A5 | Auf einen Blick lesbar | Bei 96 px Breite erkennt man vorn, hinten und Rolllage | 10 |
| A6 | Blindtest: ein Prüfer ohne Vorwissen ordnet das Bild dem Genre zu | Nennt Hochgeschwindigkeits-Gleiter, nicht Podrennen, Raumjäger oder Wipeout | 15 |
| A7 | Handwerk | Keine Löcher, kein Flackern, saubere Kanten, bewegliche Teile | 10 |
| K.-o. | Eigenständig | Form, Farben und Name sind mit keinem bekannten Fahrzeug zu verwechseln | – |

## B. Welt

Gemessen als Mittel über 12 feste Kamerapunkte.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| B1 | Nacht und Neon | Dunkle Pixel (Helligkeit < 0,25) 40 bis 75 %; leuchtend und gesättigt ≥ 8 % | 15 |
| B2 | Farbwelt | Magenta/Violett, Cyan/Blau und Warm je ≥ 12 % der gesättigten Pixel | 15 |
| B3 | Man fährt durch die Stadt, nicht an ihr vorbei | Freier Himmel ≤ 45 % der oberen Bildhälfte; Bauten überragen die Fahrbahn an ≥ 9 von 12 Punkten | 15 |
| B4 | Schichten und Bewegung | Hochstraßen, Verkehrsströme, Schildwände, Suchlichter; ≥ 4 Arten Bewegung | 15 |
| B5 | Tempo | ≥ 8 nahe Objekte pro Sekunde bei 1000 km/h; Urteil | 10 |
| B6 | Strecke bleibt lesbar | Fahrbahnrand gegen Umgebung: Kontrast ≥ 3:1; Kurven ≥ 1,2 s vorher erkennbar | 15 |
| B7 | Geschlossener Eindruck | Urteil: Gleiter, Strecke, Stadt und HUD wirken aus einem Guss | 15 |
| K.-o. | Eigenständig | Keine nachgebaute Strecke, Stadt oder Beschilderung, keine echten Marken | – |

## C. Leistung

Messrechner: Intel UHD 630, i5-9500. Canvas 1920x1080, `node scripts/perf.mjs`, ohne Bildtakt-Limit, eine ganze Autopilot-Runde. Interne Auflösung mindestens 1344x756 (70 %), sonst gilt die Messung nicht. Die Gegner sind ein Lasttest: volle Fahrphysik, eigene Steuerung und Darstellung, dicht um die Kamera.

| Nr. | Kriterium | Messung | Punkte |
| --- | --- | --- | --- |
| C1 | Solo über 100 fps | Durchschnitt ≥ 100 fps in jedem Zwölftel der Strecke | 30 |
| C2 | Solo gleichmäßig | p99 ≤ 14 ms | 10 |
| C3 | 19 Gegner nie unter 30 fps | Kein Bild über 33,3 ms | 30 |
| C4 | 19 Gegner flüssig | Durchschnitt ≥ 60 fps | 10 |
| C5 | Spiellogik für 20 Gleiter | ≤ 1,5 ms pro Bild bei 60 fps | 10 |
| C6 | Keine Müllhalde | Kein Speicherwachstum durch die Spielschleife, kein GC-Hänger | 5 |
| C7 | Kein Hänger beim Start | Erstes bewegtes Bild bis Sekunde 2: kein Bild über 50 ms | 5 |

Teilpunkte: linear bis zur Hälfte des Zielwerts, darunter null.
