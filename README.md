# Ucurifunke für Foundry VTT V14

Erste Testversion für Charaktere aus Pedipalpus, Proben vom Charakterbogen und Tickkampf.

## Installation

In Foundry unter **Spielsysteme → System installieren** die Manifest-URL einfügen.

```text
https://github.com/Tschuangtse/UcurifunkeVTT/releases/latest/download/system.json
```

Für eine manuelle Installation den Inhalt des Release-ZIPs nach `Data/systems/ucurifunke` im Foundry-Benutzerdatenordner entpacken. Die Datei `system.json` muss direkt in diesem Ordner liegen. Foundry danach neu starten. Für eine Testwelt mit Ucurifunke sind die separaten Kampfmodule und Ucurifunke Checks nicht erforderlich. TickBasedCombat und Quick Combat Actions in dieser Welt deaktiviert lassen, damit die Bedienelemente nicht doppelt geladen werden.

## Countdowns

Die Spielleitung öffnet über die **Sanduhr** in der linken Systemleiste oder über **Systemeinstellungen → Countdowns verwalten** die Countdown-Liste. Jeder Eintrag hat einen Titel und entweder eine Anzahl manuell abschließbarer Phasen oder eine Echtzeit-Dauer in Stunden, Minuten und Sekunden. Mehrere Countdowns können gleichzeitig laufen.

Neu angelegte Einträge bleiben zunächst verborgen. Erst **Starten** blendet sie oben rechts bei allen Benutzern ein. Spieler sehen ausschließlich Titel, Restwert und Status, ohne Verwaltungsbuttons. Die Spielleitung kann Phasen mit Minus abschließen oder mit Plus hinzufügen, Zeit-Countdowns pausieren/fortsetzen, Einträge bearbeiten, löschen, ausblenden oder zurücksetzen. Ausblenden pausiert einen Timer und erhält seinen Fortschritt; Zurücksetzen verlangt eine Bestätigung, stellt den Anfangswert wieder her und blendet den Eintrag aus. Abbrechen ist vorausgewählt. Das Plus funktioniert auch bei null und über den ursprünglichen Startwert hinaus; der Startwert für Zurücksetzen bleibt dabei erhalten. Änderungen an Art oder Anfangswert setzen ebenfalls zurück; reine Titeländerungen behalten den Fortschritt.

Über **± Zeit hinzufügen / abziehen** lassen sich Echtzeit-Timer um frei wählbare Stunden, Minuten und Sekunden korrigieren, auch während des Laufens oder im pausierten Zustand. Lauf-/Pausezustand und Sichtbarkeit bleiben erhalten; die Restzeit fällt nicht unter null. Der ursprüngliche Startwert für Zurücksetzen wird dabei nicht verändert.

Echtzeit-Timer verwenden die gemeinsame Serverzeit und laufen unabhängig von Kampfticks und Foundrys Spielpause. Neuladen setzt laufende Timer nicht zurück. Abgelaufene bzw. abgeschlossene Einträge bleiben bei null sichtbar, bis die Spielleitung sie ausblendet, neu startet oder löscht. Alle Verwaltungsaktionen werden über die gemeinsame SL-Warteschlange abgearbeitet.

## Token-Radialmenü

Ein Rechtsklick auf einen Token öffnet die Schnellzugriffe als Radialmenü mit größeren Icons und drei beschrifteten Bereichen: **Game System** (Höhe, vorne/hinten, Sperren, Einstellungen), **Vorbereitung** (Verbergen, Körperteile verwalten, Kampfteilnahme) und **Spielfluss** (Licht, Ziel, Status und Effekte). Vorhandene Berechtigungen und Einschränkungen der Tokentypen bleiben bestehen. Die Statusauswahl öffnet sich als Untermenü; Links- und Rechtsklick des Moduls Status Icon Counters bleiben erhalten. Rechtsklick auf das Licht öffnet weiterhin die Lichtquellen-Einstellungen. Das Menü passt seine Position an Bildschirmränder an.

## Manuelle Akteure anlegen

Charaktere, NSC und Gefolge können vollständig ohne Import angelegt werden. Eine Spielleitung öffnet den Bogen und klickt auf den Stift **Spielwerte bearbeiten** im Kopf. Spieler sehen diesen Button auch bei eigenen Akteuren nicht.

Der Editor bietet Grundwerte (Attribute, abgeleitete Werte, Beeinträchtigung und Rüstung), LE/AE/KE mit aktuellem und maximalem Wert, Regenerationsvorgaben, Fähigkeiten mit Bereich, Gesamtwert, drei Probenattributen und Würfeloption sowie Angriffe, Waffen, Rüstung, Ausrüstung und freie Eigenschaften/Notizen. Einträge lassen sich hinzufügen, ändern und entfernen; erst **Spielwerte speichern** übernimmt die Änderungen. Gesamtwerte werden direkt eingetragen. Abgeleitete Werte werden nicht automatisch aus den Attributen berechnet.

LE, AE und KE sind im Bogen stets sichtbar, auch bei einem Maximum von null. Die bisherigen Dialoge für Schaden und Regeneration bleiben über die Energieleiste erreichbar. Manuelle Änderungen der LE werden mit der Schadensübersicht abgeglichen: bestehende Quellen bleiben soweit möglich erhalten, zusätzlicher Verlust wird als „Manuelle Anpassung“ vermerkt. Für Angriffe können fertige AT/FK- und PA-Probenwerte sowie Schaden, Reichweite, Tickkosten und BE-Toleranz hinterlegt werden.

## Erster Test

1. Eine Welt mit dem Spielsystem Ucurifunke anlegen. Im Charakterverzeichnis **Pedipalpus importieren** wählen und eine gespeicherte Charakterdatei im JSON-Format öffnen. Der Button erzeugt einen neuen Actor. Über **Daten importieren** im Kontextmenü eines vorhandenen Actors kannst du stattdessen dessen Namen, Spielwerte und Inventar durch die Daten aus der Datei ersetzen.
2. Im Bogen zwischen **Grundwerte**, **Kampf**, **Mundan**, **Magie** und **Klerikal** wechseln. Jeder Reiter hat eine Suche. In den drei Fertigkeitsreitern mit vorhandenen Proben lässt sich zusätzlich nach Bereich filtern. Über das Auge neben dem Charakternamen lässt sich Wahrnehmung würfeln. Der Dialog schlägt Klugheit, Intuition und Intuition vor.
3. Zwei Tokens auf einer Szene platzieren, in einen Kampf aufnehmen und die Tickleiste öffnen. Das Fragezeichen im Fensterkopf zeigt die Hinweise für deine Rolle. Vor dem Start Initiative würfeln und die aus dem Bogen übernommenen Werte für BE und RE prüfen oder überschreiben. Beim Schließen der Zeitleiste verschwinden ihre Token-Markierungen.
4. Im laufenden Kampf einen Token auswählen. Über **Offensiv → Nahkampfangriff** eine getragene Waffe wählen, den Waffentickwert prüfen und die Probe bestätigen. Die Ticks fallen unabhängig vom Würfelergebnis an. Wird der Modifikatordialog abgebrochen, werden keine Ticks verbucht.
5. Den Ablauf mit einem Spieler wiederholen, der Besitzer des Actors ist. Ein Spieler ohne Besitzrechte darf dessen Aktionen nicht buchen.
6. Im Probenfenster **Verdeckte Probe** wählen und aus Spieler- und Spielleitersicht prüfen. Das W20-Symbol unten in der linken Szenenleiste öffnet einen Dialog mit je einem Zahlenfeld für W3, W6 und W20. Die Chatkarte gruppiert die Einzelwürfe nach Würfelart und zeigt die Gesamtsumme.
7. Im Reiter **Kampf** eine Kampftechnik über **AT**, **PA** oder **FK** würfeln. Toleranz, Tickkosten und Boni werden beim Würfeln je Charakter und Technik gespeichert. Mit einem passenden ausgewählten Token im laufenden Kampf können die Tickkosten im Dialog gebucht werden.
8. Einen Pedipalpus-Befehl direkt in den Chat einfügen. `/attributecheck`, `/skillcheck`, `/AT`, `/PA` und `/FK` öffnen den gleichen Proben­dialog wie der Bogen.
9. Im Kopf eines eigenen Charakterbogens **Aus Pedipalpus aktualisieren** wählen. Die Vorschau zeigt Änderungen an Grundwerten, Fertigkeiten, Ausrüstung und Zuständen. Die Bestätigung aktualisiert den vorhandenen Akteur samt Inventar und behält seine Foundry-Verknüpfungen und Kampftechnik-Einstellungen.
10. Genau einen sichtbaren Token als Ziel markieren und einen öffentlichen Angriff würfeln. Nach einem gelungenen Angriff kann der Besitzer des Ziels oder die Spielleitung im Chat die Parade würfeln oder auf sie verzichten. Nach einer misslungenen oder ausgelassenen Parade können der Angreifer oder die Spielleitung Schaden würfeln. Der Dialog schlägt die Schadensformel der Waffe vor, die Karte zeigt Trefferpunkte, Rüstungsschutz und verbleibende Schadenspunkte.
11. Im Reiter **Zustände** die stufenlosen und abgestuften Zustände bearbeiten. Ein Klick auf den Namen zeigt den Regeltext aus Pedipalpus. Die Unterdrückung abgestufter Zustände wechselt zwischen **Nein**, **Ganz**, **1 Stufe** und **2 Stufen**. Eisern und Ausdauernd wirken wie in Pedipalpus.
12. Beim Import werden Tiere, Personen, Dämonen, Untote und Chimären als verknüpfte Akteure vom Typ **Gefolge** angelegt. Sie übernehmen dabei die Ownership des Hauptcharakters. Ein erneuter Import aktualisiert vorhandenes Gefolge anhand der Pedipalpus-Kennung und behält dessen Token und Bilder. Fehlt ein Mitglied in einer ausdrücklich exportierten Gefolgeliste, werden sein Akteur und seine platzierten Token entfernt. Spieler ohne Anlegerecht können neues Gefolge vormerken. Löschungen werden der Spielleitung ebenfalls unter **Gefolge übernehmen** vorgelegt.
13. Im Kampfkosten-Dialog bleiben bestätigte Änderungen je Akteur, Handlung und Waffe gespeichert. **Zurücksetzen** stellt die aktuelle Vorgabe wieder her. Der **Kampffokus** unter Kampfwerte wirkt auf Nahkampfangriff, Parade und Ausweichen. **Haltung wechseln** öffnet denselben Regler und bucht bei Bestätigung 4 Ticks. **Ausweichen** nutzt den importierten oder manuell gespeicherten Ausweichwert. Die Schnellhandlung würfelt und bucht bei Bestätigung 4 Ticks.

## Umfang der Testversion

In der Token-Konfiguration und beim Prototyp-Token steht unter **Darstellung / Appearance → Belegte Fläche** die Option **Unverzerrtes Bild mit Schatten** bereit. Das Bild behält sein Seitenverhältnis und wird unten mittig dargestellt. Eine Ellipse in frei wählbarer Farbe und Deckkraft zeigt die gesamte belegte Fläche. Beispielsweise bleibt ein rundes Porträt bei 1×2 Feldern rund; bei 2×2 wächst es proportional mit. Die Einstellung gilt pro Token und lässt sich für neue Token am Prototyp hinterlegen. Nach dem Deaktivieren gelten wieder die normalen Foundry-Einstellungen für Bildanpassung und Anker. Token-Größe, Auswahlfläche, Bewegung und Lichtquellen bleiben unverändert. Es gelten die normalen Foundry-Berechtigungen für die Token-Konfiguration.

Unter **Spieleinstellungen → Systemeinstellungen → Neue Token: Unverzerrtes Bild mit Schatten** kann die Spielleitung die Darstellung als kampagnenweite Vorgabe einschalten. Sie greift beim Erstellen neuer Token, auch aus bereits vorhandenen Akteuren. Ausdrücklich gespeicherte Token- oder Prototyp-Einstellungen haben Vorrang. Bereits platzierte Token werden durch das Umschalten der Vorgabe nicht verändert.

Beim Anlegen eines Akteurs steht zusätzlich **Gegenstand** zur Auswahl. Sein eigener Bogen enthält Härte (0–30), Struktur (0–3, anfänglich 3), Beschreibung, Größe und Gewicht. Gegenstands-Token zeigen ihren Struktur-Balken bei Beschädigung an und blenden ihn bei 3 Punkten aus. Sie haben keine Handlungen, Ausrüstung oder Zustände. Die Lichtsteuerung mit Presets und den beiden Reichweitenringen steht ihnen zur Verfügung.

Rechts im Token-Menü öffnet ein Rechtsklick auf die Flamme den Lichtdialog. Fackel, Laterne und Flim Flam füllen die Felder vor. Die Lichtstufe ist von 0 bis 16 einstellbar, gedämpftes Licht beträgt immer das 1,5-Fache. Ein Regler steuert die Farbintensität von 0 bis 1. Fackel und Laterne verwenden 0,3, Flim Flam 0,5. **Licht anwenden** merkt sich die Einstellung am Charakter. Ein Linksklick auf die Flamme schaltet vorhandenes Licht aus und stellt beim nächsten Klick die vollständigen vorherigen Einstellungen wieder her. Auch Lichtstufe 0 schaltet das Licht aus. Dünne Kreise markieren die Ränder des hellen und gedämpften Lichts und berücksichtigen Wände und die Sichtbarkeit des Tokens. Neue benannte Presets und Änderungen an bestehenden Presets gelten für die ganze Kampagne. Spieler mit Besitzrechten am Token können sie ebenso nutzen und bearbeiten wie die Spielleitung.

Über den Reitern stehen aktuelle und maximale Energien. **LE** öffnet die Schadensübersicht, **AE** und **KE** lassen sich direkt bearbeiten. **Regeneration** zeigt die Gutschrift vor dem Anwenden an. Beim Aktualisieren über den Bogen ist **LE, AE, KE und Schadensübersicht beibehalten** vorausgewählt.

In einem laufenden Tickkampf kann das Ziel eines öffentlichen Nahkampfangriffs im Chat **Ausweichen** wählen. Die Reaktion kostet auch bei einem Fehlschlag 4 Ticks. Die Berechnung berücksichtigt BE, den aktuellen Tickwert, Kampffokus und Überanstrengung. Wahrnehmung des Angriffs, Umzingelung, Rennen, Körperlage und beengte Umgebung werden im Dialog angegeben. Bei gleicher Qualität trifft der Angriff.

Über den Stern am Würfelknopf lassen sich Proben je Benutzer und Akteur als Favoriten speichern. Sobald ein Favorit gespeichert ist, erscheint vor **Grundwerte** der Reiter **Favoriten** mit Suche. Wahrnehmung bleibt über das Auge im Bogenkopf erreichbar. Wer in Foundry Skriptmakros erstellen und ausführen darf, kann Würfelknöpfe auf die Makroleiste ziehen. Im Kampfreiter lassen sich Waffen in Sets speichern und Rüstungen an- oder ablegen. Charaktere können beim Import oder Aktualisieren zusätzlich ein Porträt erhalten. Das Zahnrad im Bogenkopf öffnet die Einstellungen für Bogendesign und den Klang eigener Würfe.

Der Import liest Pedipalpus-Speicherdateien direkt. Er übernimmt gespeicherte Spielwerte und berechnet unterstützte Waffenwerte und Ladezeiten aus den enthaltenen Daten. Der Charakterbogen berücksichtigt die aus Pedipalpus übernommenen automatischen Zustandsfolgen für Attribute, GS, RE und Proben. Situative Abzüge, Ausnahmen und besondere Schadensregeln lassen sich im jeweiligen Dialog berücksichtigen. In Pedipalpus erzeugte Chatbefehle enthalten ihre Abzüge bereits.

Ein erneuter Import aus Pedipalpus ergänzt bei älteren Foundry-Charakteren die Einzelwerte für Kampfproben und stellt Ritualproben und Wunder anhand der Quelldatei bereit.

Die Tickleiste basiert auf TickBasedCombat 0.3.12 von Tschuangtse und Phil Reif. Die Aktionsleiste basiert auf Ucurifunke Quick Combat Actions 0.2.1 von Tschuangtse.

## Segmentierte Token und Effekte

Körperteile werden als eigener Akteurtyp **Körperteil** angelegt. Sie besitzen nur Namen, Bild und aktuelle/maximale LE. Zuerst Haupttoken und Körperteile auf einer Szene anordnen, dann als Spielleitung im Token-Menü des Haupttokens über das Puzzle-Symbol die Körperteile auswählen und die Anordnung speichern. Weitere Platzierungen des Hauptakteurs erzeugen jeweils eine eigene Gruppe. Gruppen verwenden unverbundene Token, damit ihre LE voneinander unabhängig bleiben. Beim Bewegen des Haupttokens folgen die Körperteile; sie können auch einzeln umpositioniert und die neue Anordnung erneut gespeichert werden. LE-Verlust eines Körperteils wird in derselben Höhe beim Haupttoken vermerkt. Überkill zählt nur bis zu den tatsächlich vorhandenen Körperteil-LE; Heilung bleibt beim Körperteil. Körperteile erhalten keine eigenen Kampfzüge oder Zustände.

Das gemeinsame Weltkompendium **Ucurifunke · Effekte** enthält die Standardvorlagen (Regeneration I, Astrale Regeneration und zwei Verlangsamungs-Vorlagen) sowie alle eigenen Effekte. Eine Vorlage auf einen Token oder seinen Bogen ziehen und Intervall, Wiederholung, Dauer beziehungsweise „Permanent“ wählen. Ohne Begegnung wartet der Effekt auf den nächsten aktiven Kampf dieser Szene. Die Dauer läuft anhand der verstrichenen Kampfticks, nicht anhand der Uhrzeit.

Wiederkehrende Effekte stehen als **Effektname (Tokenname)** in der Zeitleiste und werden bei Fälligkeit über den Vorwärts-Knopf manuell ausgelöst. Sie würfeln oder verändern keine Ressourcen von allein. Durchgängige Wirkungen gelten sofort und stehen rechts in einer einklappbaren, scrollbaren Effektspalte. Beim Darüberfahren wird der betroffene Token markiert. Das Zauberstab-Symbol im Token-Menü öffnet die Effektverwaltung, auch vor Kampfbeginn.

Eigene Vorlagen lassen sich direkt im gemeinsamen Kompendium mit dem Typ **Effektvorlage** oder über **Neuer Effekt** im Gegenstandsverzeichnis erstellen. Beide Wege speichern im selben Kompendium. Der Editor unterstützt aktuelle und maximale Energien bei periodischen Wirkungen sowie Attribute, abgeleitete Werte, BE und Tickkosten. Durchgängige Änderungen werden nur für den betroffenen Token berechnet und verändern die importierten Grundwerte nicht. Absolute Änderungen werden zuerst addiert, danach wird die Summe der Prozentänderungen angewendet. Tickkosten werden aufgerundet. Erneutes Anwenden derselben Vorlage erneuert den Effekt, außer „Mehrfachanwendung addiert sich“ ist aktiviert. Für Spieleranfragen muss eine Spielleitung verbunden sein; sie führt Schadensweitergabe und Effekte über eine gemeinsame Warteschlange aus.

Für **Erschwernis**, **Erleichterung** oder **Tickkosten** die Wirkungsart **Durchgängig** wählen. Probenmodifikatoren lassen sich auf alle Proben, Probenkategorien, Fertigkeitsbereiche, einzelne Fähigkeiten oder verwendete Attribute begrenzen. Die Kategorie „Körperlich“ umfasst Körperfertigkeiten, Kampfproben und körperliche Attribute einschließlich kMR und RE. Tickkosten können für alle Handlungen, eine der vier Handlungskategorien oder eine bestimmte Handlung gelten. Damit sind beispielsweise „körperliche Proben um 2 erschwert“ und „Bewegungshandlungen um 1 Tick beschleunigt“ möglich. Die geltenden Probenmodifikatoren erscheinen im Dialog und in der Chatkarte.

**Alle Effektvorlagen bleiben im Weltkompendium bei Systemupdates erhalten.** Beim ersten Start durch eine Spielleitung werden die mitgelieferten Vorlagen und bisherige eigene Weltvorlagen automatisch zusammengeführt. Das bisherige Systemkompendium wird ausgeblendet. Neue Standardvorlagen werden bei späteren Updates ergänzt; vorhandene Anpassungen werden nicht überschrieben und gelöschte Vorlagen nicht erneut angelegt. Alte Weltdokumente bleiben als Verweise erhalten; ihr Bearbeiten-Knopf öffnet die übernommene Kompendiumsvorlage. Spieler können das gemeinsame Kompendium lesen und seine Vorlagen verwenden; die Spielleitung kann sie bearbeiten. **Icon wählen** öffnet die Bildauswahl, **Speichern** übernimmt die Änderungen. Änderungen an einer Vorlage verändern bereits laufende Instanzen erst nach erneuter Anwendung.

## Entwicklung und Paketbau

Der Importknopf im Akteursverzeichnis erkennt auch Dateien `*.nsc.json` aus dem NSCGenerator und legt einen Akteur vom Typ **NSC** an. Einen bestehenden NSC kann man über seinen Bogen oder **Daten importieren** aktualisieren. Tooltip und Dateiauswahl richten sich nach dem tatsächlichen Akteurtyp: **Charakter** verwendet Pedipalpus-Dateien, **NSC** verwendet NSCGenerator-Dateien. Das jeweils andere Format wird beim Aktualisieren abgewiesen. Aufgabenbereiche verwenden drei im Probenfenster gewählte Attribute. Zauber, Rituale und Liturgien übernehmen die hinterlegten Attribute. Merkmale und Kräfte ohne gültige Probe erscheinen ohne Würfelknopf.

Nach `npm ci` lassen sich mit Node.js die Tests über `npm test` ausführen. `npm run package` erstellt das Effektkompendium aus `pack-sources/effects` und legt Manifest und installierbares ZIP in `dist/` ab. Für den Paketbau wird ein `tar` mit ZIP-Unterstützung benötigt, wie es Windows mitliefert.

Die AP-Historie zeigt die neuesten Einträge oben. Das verbreiterte AP-Fenster und umbrechende Tabellenzellen vermeiden horizontales Scrollen; Bearbeiten und Löschen beziehen sich auf den jeweiligen Originaleintrag.
