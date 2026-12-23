# Zurückgestellt

Punkte aus der Bewertung vom 22.12.2026 (Stand `v0.2.0`), die bewusst **nicht** umgesetzt werden. Damals gab es für den Gleiter 87 von 90 Punkten ohne Blindtest, für die Welt 95 und für die Leistung 91 von 100. Die Kriterien stehen in [GOALS.md](GOALS.md).

Gesammelt bei vier Beteiligten: Hauptprüfer und Blindprüfer (Neon 4 High) und den Agenten, die Gleiter und Stadt gebaut haben. „Punkte“ ist der Abzug des Hauptprüfers, 0 heißt: bringt keine Note. Die Zeiten sind Schätzungen der Agenten für ihre eigene Arbeit.

## Gleiter

| Punkt | Punkte | Beim Fahren sichtbar | Aufwand | Risiko | Was zu tun wäre | Warum nicht jetzt |
| --- | --- | --- | --- | --- | --- | --- |
| Weiße Rennstreifen entfernen | 0 | deutlich | 12 min | mittel | Weiße Winkel an Bug, Flossen und Gondeln streichen, Orange und Navy direkt aneinander, Weiß nur für die 73 | Nimmt laut Blindprüfer WipEout-Anteil, aber Weiß gehört zum Bild des Nutzers. Offene Geschmacksfrage. |
| Gabelform vorn zurücknehmen | 0 | deutlich | 30–40 min | hoch | Flossenspitzen (`wingLead`) etwa 0,8 m zurück, Kerbe zum Bug füllen, Bug kürzer und breiter | Stärkster WipEout-Anteil. Ohne Gabel rückt die Form aber näher an bekannte F-Zero-Gleiter. Nur mit neuem Blindtest. |
| Mehr Nieten, Feinmechanik, Abrieb | 1 | nein | 25–30 min | mittel | Mehr Aggregate, feinere Texturen, Abrieb in `bake_ship.py` erhöhen | Im Rennen etwa ein Bildpunkt groß, macht den Gleiter unruhig |
| Rumpf als ein einziges Netz | 0 | etwas | 45–90 min | hoch | Echte Übergangsflächen statt sechs ineinander steckender Körper | Reißt Lack, Texturen und Füllgrad mit, Ergebnis unsicher |
| Dunkles Kanzelglas | 0 | nein | klein | gering | Glas stark tönen | Verdeckt das Cockpit-HUD aus dem Bild des Nutzers |

## Welt und Fahrgefühl

| Punkt | Punkte | Beim Fahren sichtbar | Aufwand | Risiko | Was zu tun wäre | Warum nicht jetzt |
| --- | --- | --- | --- | --- | --- | --- |
| Dunst und Verkehr in den Schluchten | 0 | offen | offen | offen | Warmer Dunst von unten im Nebel-Shader, Verkehr auf mehreren tiefen Ebenen | Erst nach den neuen Bautypen sinnvoll zu beurteilen |
| Pfeile in den Banden auch in der Ferne | 0,5 | etwas | 10 min | mittel | In der Ferne weniger, dafür breitere Pfeile (`line()` in `track-mesh.ts`) | Kann flimmern. Das Verblassen ist Absicht. |
| Randkontrast in Halbröhre und Arkologie | 1 | etwas | 10–15 min | mittel | Dunkler Streifen am Handlauf, hellere Kante | Das Ziel von 3:1 ist mit 3,2 und 3,3 erfüllt. Mehr Cyan drückt die anderen Farben. |
| Mehr Schubplatten auf der Fahrbahn | 0 | deutlich | mittel | gering | Weitere Zonen `dash` in `layout.ts` | Acht gibt es schon. Mehr ändern Rundenzeit und Fahrgefühl. |
| Scheinbare Überschneidungen von Bauten | 1 | etwas | 10–15 min | hoch | Endturm und Einschienenbahn versetzen | Nur Perspektive, nichts durchdringt sich. Verschieben erzeugt leicht neue Stellen. |

## Leistung

| Punkt | Punkte | Beim Fahren sichtbar | Aufwand | Risiko | Befund | Warum nicht |
| --- | --- | --- | --- | --- | --- | --- |
| Hänger beim Start | 2 | nein | groß | mittel | Mit Bildtakt 0 von 20 Starts mit einem Bild über 50 ms, ohne Bildtakt 2 von 10 (342 und 560 ms) | Tritt nur in der Messung ohne Bildtakt auf |
| Ungleichmäßige Rechenzeit (C2) | 4 | nein | groß | hoch | p99 rund 25 ms ohne Bildtakt, 13,6 bis 14,1 ms mit | Ohne Bildtakt misst man vor allem, wie Chrome Bilder staut |
| Einzelnes Bild über 33 ms mit 19 Gegnern (C3) | 2 | nein | groß | hoch | 1 von 6467 Bildern ohne Bildtakt, mit Bildtakt keines | Fremde Last auf dem Messrechner. Bei Gelegenheit auf ruhigem Rechner nachmessen. |

Erledigt ist der Verdacht auf ein Speicherleck (C6). Über vier Runden mit 19 Gegnern wächst der bereinigte Speicher um 0,17, 0,06, 0,01 und 0,04 MB.

## Offen nach 0.3.0

Hinweise aus der Hauptprüfung und dem Blindtest vom 23.12.2026. Keiner davon war ein Ausschlussgrund.

| Punkt | Beim Fahren sichtbar | Was zu tun wäre |
| --- | --- | --- |
| Düsenflammen wirken im Normalflug steif | etwas | Länge und Rand leicht flackern lassen, ohne die ruhige Kegelform aufzugeben |
| Rechte Seite am Ende der Gasse ist kahl (12,4 s) | etwas | Ein bis zwei hohe Bauten im Mittelgrund, nichts dicht an der Strecke |
| Fahrspurlinie verschmilzt in Kurven mit dem Düsenstrahl | deutlich | Linie dicht am Gleiter abdunkeln oder den Strahl stärker blau färben |
| Keine Warnpfeile vor zwei blinden Kuppen | etwas | Pfeiltafeln wie an den anderen Kurven |
| Zeitanzeige vor sehr hellen Schildern (4,0 s) | etwas | Dunklen Saum der Ziffern verstärken |
| Hänger von rund 750 ms kurz nach dem Losfahren, nur ohne Bildtakt (3 von 4 Starts) | nein | Mit Bildtakt in 6 Starts höchstens 20,6 ms je Bild. Vermutlich staut Chrome Bilder, nicht weiter untersucht |
| Flossenwurzel und Flanken wirken in Nahaufnahme flach | nein | Übergang zum Rumpf ausformen, danach neu backen |

## Weitere Hinweise der Agenten

Nicht in der Matrix, aber gut zu wissen:

- **73 von der Seite:** Sie liest sich von schräg vorn wie „EL“, weil sie nach hinten ausgerichtet ist und über die Kante klappt.
- **Gegner:** Alle haben dieselbe Form und kein Bremslicht, ihre Detailstufen wechseln hart. Solange sie nur ein Lasttest sind, reicht das.
- **Gebackene Texturen:** Sie gelten nur für genau eine Rumpfform. Eine Prüfsumme beim Bauen würde ein vergessenes Backen melden.
- **Fassaden:** Aus der Nähe wirken sie fleckig (rund 9 cm je Bildpunkt). Einzelheiten erscheinen erst ab etwa 400 m (`FINE_RANGE` in `kit.ts`).
- **Gesimse und Balkonringe:** Sie fehlen im Abstandstest, ein Gesims kann deshalb durch ein Schild laufen.

## Obergrenze

Beide Erbauer und der Hauptprüfer halten 100 Punkte mit dieser Technik für nicht erreichbar. Realistisch sind 89 von 90 beim Gleiter, 97 bis 98 bei der Welt und 94 bis 95 bei der Leistung. Grenzen sind die Modellierung aus Querschnitten im Code, 85 % interne Auflösung auf der Intel UHD 630 und gemaltes statt berechnetes Licht.
