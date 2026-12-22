# AperioPlan Desktop-Werkzeuge (CAD-Bridge, PCB-Bridge & Fernsteuerung)

Brücke zwischen dem Konstruktions-/Elektronik-Arbeitsplatz und AperioPlan.

| Projekt | Zweck | Ziel |
|---|---|---|
| `AperioPlan.Core` | API-Client, JSON-Parser, DPAPI-geschützte Einstellungen, Arbeitsbereich – ohne externe Pakete | .NET 4.8 + .NET 8 |
| `AperioPlan.SwAddin` | SolidWorks-Add-in: Speichermaske, Nummernvergabe, Eigenschaften, Zeichnung anlegen, Aus-/Einchecken, Versionsstand, Wo verbaut? | .NET 4.8 (x64) |
| `AperioPlan.ExportWorker` | Erzeugt bei Freigaben automatisch PDF, DXF und STEP | .NET 4.8 (x64) |
| `AperioPlan.ViewConverter` | Wandelt native CAD-Dateien für die 3D-Ansicht im Browser nach STEP um (SolidWorks, Inventor, Solid Edge, CATIA V5) | .NET 8 (Windows) |
| `AperioPlan.PcbBridge` | KiCad-Wächter: Nummernvergabe, Aus-/Einchecken, Stückliste und Fertigungsdaten (Gerber, Bohrdaten, STEP) | .NET 8 (Win/Linux/macOS) |
| `AperioPlan.RemoteHelper` | Windows-Hilfsprogramm für Fernsteuerung im Videoanruf (mit lokalem Bestätigungsdialog und Stopp-Banner) | .NET 8 (Windows) |
| `AperioPlan.Cli` | `aperio-cad` – CAD-Funktionen auf der Kommandozeile (Skripte, Tests, andere CAD-Systeme) | .NET 4.8 + .NET 8 |
| `AperioPlan.Core.Tests` | Einheitentests für JSON-Parser, API-Client und DPAPI-Einstellungen | .NET 8 |

## Bauen (Windows mit SolidWorks und Visual Studio 2022 / .NET SDK 8)

```bat
cd cad-bridge
dotnet build AperioPlan.CadBridge.sln -c Release
```

Liegt SolidWorks nicht unter `C:\Program Files\SOLIDWORKS Corp\SOLIDWORKS`, den Pfad zur API angeben:
`dotnet build -c Release /p:SolidWorksApiPath="D:\SOLIDWORKS\api\redist"`

## Installieren

1. In AperioPlan unter **Einstellungen → API-Schlüssel** einen Schlüssel „CAD-Wächter“ (empfohlen: Bereich `cad`, für KiCad `pcb`, für Fernsteuerung `remote-helper`) erzeugen. Auf Windows-Arbeitsplätzen wird der Schlüssel lokal per Windows DPAPI benutzergebunden verschlüsselt gespeichert.
2. `src\AperioPlan.SwAddin\bin\Release\net48\register.cmd` **als Administrator** ausführen.
3. SolidWorks starten → *Extras → Zusatzanwendungen* → „AperioPlan CAD-Wächter“ aktivieren (auch „Beim Start“).
4. Menü **AperioPlan → Einstellungen …**: Server-Adresse und API-Schlüssel eintragen, „Verbindung testen“.

## So arbeitet der Wächter

* **Speichern einer neuen Datei** → Speichermaske öffnet sich (Felder und Kataloge legt der Administrator im Web fest).
  Der Server vergibt die Nummer `0100-100-00-0000-00_Benennung`, der Wächter schreibt alle Eingaben als
  Custom Properties in die Datei und speichert sie im lokalen Arbeitsbereich
  (`%USERPROFILE%\AperioPlan\Arbeitsbereich\Projekte\0100_…\01_CAD`). Auf Wunsch wird die passende Zeichnung
  (`.slddrw`) mit gleicher Nummer und Firmenvorlage angelegt.
* **Strg + S auf einer nicht ausgecheckten Datei** → Hinweis „Gesperrt durch …“ bzw. Angebot zum Auschecken.
* **Freigegebene Stände** sind schreibgeschützt; Änderungen laufen über **Neuer Versionsstand** (00 → 01) mit Begründung.
* **Einchecken** lädt die Datei hoch; bei Baugruppen wird die Struktur (Stückliste) mit übertragen.
* **Wo verbaut?** zeigt vor Änderungen alle Baugruppen und Projekte, die das Teil verwenden.

## Export-Dienst

Auf einem Rechner mit SolidWorks-Lizenz (z. B. als geplante Aufgabe „bei Anmeldung“):

```bat
AperioPlan.ExportWorker.exe --formats pdf,dxf,step --interval 20
```

## Umwandlungsdienst für die 3D-Ansicht

Native CAD-Dateien (`.sldprt`, `.sldasm`, `.ipt`, `.iam`, `.par`, `.psm`, `.asm`, `.CATPart`, `.CATProduct`, Parasolid,
ACIS, JT) kann nur das jeweilige CAD-Programm lesen. Öffnet jemand eine solche Datei in AperioPlan, entsteht ein
Umwandlungsauftrag. Auf einem Windows-Rechner mit dem Programm holt der Umwandlungsdienst den Auftrag ab, öffnet die
Datei unsichtbar und schreibgeschützt, speichert sie als STEP und lädt das Ergebnis hoch:

```bat
AperioPlan.ViewConverter.exe --interval 15
```

Der Dienst erkennt selbst, welche Programme installiert sind. Liegt die Projektablage auf einem Netzlaufwerk
(Einstellungen → Speicherorte → Windows-Pfad), öffnet er Baugruppen direkt dort, damit alle Teile gefunden werden.
Für Creo und NX gibt es noch keine Umwandlung – dort zeigt AperioPlan das in der Datei gespeicherte Vorschaubild.

## Kommandozeile

```bat
aperio-cad config --server https://plan.firma.de --token ap_...
aperio-cad new --project 0100 --type part --sub 100 --name Rahmen --drawing --prop Werkstoff=S235JR --prop Beschaffung=Eigenfertigung --prop Gezeichnet="Max Mustermann"
aperio-cad checkout 0100-100-00-0000
aperio-cad checkin C:\...\0100-100-00-0000-00_Rahmen.sldprt -m "Bohrbild angepasst"
aperio-cad state 0100-100-00-0000 review
aperio-cad where-used 0100-100-00-0000
```
