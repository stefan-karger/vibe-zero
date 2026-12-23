# Zurückgestellt

Bekannte Schwächen und Ideen, die bewusst offen sind. „Sichtbar“ heißt: fällt beim Fahren auf. Die Kriterien stehen in [GOALS.md](GOALS.md).

## Gleiter

| Punkt | Sichtbar | Was zu tun wäre | Warum nicht jetzt |
| --- | --- | --- | --- |
| Düsenflammen wirken im Normalflug steif | etwas | Länge und Rand leicht flackern lassen, ohne die ruhige Kegelform aufzugeben | Klein, kommt bei Gelegenheit |
| Fahrspurlinie verschmilzt in Kurven mit dem Düsenstrahl | deutlich | Linie dicht am Gleiter abdunkeln oder den Strahl stärker blau färben | Braucht einen Eingriff in den Fahrbahn-Shader |
| Rumpf als ein einziges Netz | etwas | Echte Übergangsflächen statt ineinander steckender Körper | Reißt Lack, Texturen und Füllgrad mit, Ergebnis unsicher |
| Mehr Nieten, Feinmechanik, Abrieb | nein | Mehr Aggregate, feinere Texturen | Im Rennen etwa ein Bildpunkt groß, macht den Gleiter unruhig |
| Dunkles Kanzelglas | nein | Glas stark tönen | Verdeckt die Anzeigen im Cockpit |
| Heckflügel statt der beiden Flossen | deutlich | Ein breites Blatt zwischen den Gondeln, wie bei Tourenwagen | Drei Entwürfe gebaut und verglichen, die Flossen bleiben |

## Stadt und Strecke

| Punkt | Sichtbar | Was zu tun wäre | Warum nicht jetzt |
| --- | --- | --- | --- |
| Keine Warnpfeile vor zwei blinden Kuppen | etwas | Pfeiltafeln wie an den anderen Kurven | Kommt mit der nächsten Runde Beschilderung |
| Rechte Seite am Ende der Gasse ist kahl | etwas | Ein bis zwei hohe Bauten im Mittelgrund, nichts dicht an der Strecke | Eine frühere Fassung wirkte dort überladen |
| Zeitanzeige vor sehr hellen Schildern | etwas | Dunklen Saum der Ziffern verstärken | Nur an einer Stelle |
| Dunst und Verkehr in den Schluchten | offen | Warmer Dunst von unten, Verkehr auf mehreren tiefen Ebenen | Kostet Bilder pro Sekunde |
| Mehr Schubplatten auf der Fahrbahn | deutlich | Weitere Zonen `dash` in `layout.ts` | Acht gibt es schon. Mehr ändern Rundenzeit und Fahrgefühl. |
| Pfeile in den Banden auch in der Ferne | etwas | In der Ferne weniger, dafür breitere Pfeile (`line()` in `track-mesh.ts`) | Kann flimmern. Das Verblassen ist Absicht. |
| Randkontrast in Halbröhre und Arkologie | etwas | Dunkler Streifen am Handlauf, hellere Kante | Das Ziel von 3:1 ist erfüllt. Mehr Cyan drückt die anderen Farben. |
| Scheinbare Überschneidungen von Bauten | etwas | Endturm und Einschienenbahn versetzen | Nur Perspektive, nichts durchdringt sich |

## Leistung

| Punkt | Sichtbar | Befund | Warum nicht jetzt |
| --- | --- | --- | --- |
| Hänger von rund 750 ms kurz nach dem Losfahren, nur ohne Bildtakt | nein | 3 von 4 Starts. Mit Bildtakt in 6 Starts höchstens 20,6 ms je Bild | Vermutlich staut Chrome Bilder, im Normalbetrieb nicht zu sehen |
| Ungleichmäßige Rechenzeit | nein | p99 rund 25 ms ohne Bildtakt, 13,6 bis 14,1 ms mit | Ohne Bildtakt misst man vor allem, wie Chrome Bilder staut |

## Smartphone

| Punkt | Sichtbar | Was zu tun wäre | Warum nicht jetzt |
| --- | --- | --- | --- |
| Noch auf keinem echten Gerät gemessen | offen | iPhone und einfaches Android ausprobieren, vor allem auf Wärme und Bildrate nach zehn Minuten | Geprüft ist es im nachgestellten Handy mit gebremstem Prozessor, die Grafikkarte ist dort die eines Laptops. `?info` zeigt, was ein Gerät schafft |
| Vibrieren nur bei Boost und Seitenschub, nur auf Android | etwas | Auch bei Bande und Rempler | iPhones erlauben es Webseiten nicht, und zu viel davon nervt |
| Lenken durch Neigen | nein | Lagesensor auswerten | Braucht auf dem iPhone eine Freigabe und damit ein Menü |

## Gut zu wissen

- **Gegner:** Alle haben dieselbe Form, mit spitzer Nase statt Schneide und ohne Bremslicht, ihre Detailstufen wechseln hart. In der Fahrt fällt das kaum auf, unterscheiden lassen sie sich an der Farbe.
- **Gebackene Texturen:** Sie gelten nur für genau eine Rumpfform. Nach jeder Formänderung muss `tools/blender/bake-ship.mjs` laufen.
- **Fassaden:** Aus der Nähe wirken sie fleckig (rund 9 cm je Bildpunkt). Einzelheiten erscheinen erst ab etwa 400 m (`FINE_RANGE` in `kit.ts`).
- **Gesimse und Balkonringe:** Sie fehlen im Abstandstest, ein Gesims kann deshalb durch ein Schild laufen.
