<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="AperioPlan" width="340">
  </picture>
</p>

<p align="center">
  <b>Projektverwaltung, CAD-Zentrale und Firmen-Plattform für den Maschinen- und Anlagenbau</b><br>
  Version 0.5.0 · selbst betrieben · im Browser · verschlüsselt · Deutsch (Englisch in Vorbereitung) · MIT-Lizenz
</p>

<p align="center">
  <img src="docs/screenshots/03-kanban.png" alt="Kanban-Board eines Projekts" width="900">
</p>

Der Name kommt vom lateinischen *aperio* – „ich öffne, mache sichtbar“. AperioPlan bringt alles, was in einem Projekt passiert, an einen Ort: Aufgaben und Termine, Dateien und CAD-Daten, Zeiten und Urlaub, Gespräche und Ideen. Es läuft auf dem eigenen Server der Firma, auf einer virtuellen Maschine oder auf einem kleinen Rechner wie dem Raspberry Pi. Die Daten verlassen das Haus nicht.

---

## Inhalt

* [Was AperioPlan kann](#was-aperioplan-kann)
* [Bildschirmfotos](#bildschirmfotos)
* [Installation](#installation)
* [Verschlüsselte Verbindung (HTTPS)](#verschlüsselte-verbindung-https)
* [Bedienung im Alltag](#bedienung-im-alltag)
* [Aktualisieren](#aktualisieren)
* [Deinstallieren](#deinstallieren)
* [Handbücher](#handbücher)
* [Für Entwickler](#für-entwickler)
* [Lizenz](#lizenz)

---

## Was AperioPlan kann

Jedes Werkzeug ist eine **App**. Eine neue Installation startet schlank mit **Chat** und **E-Mail**; alles Weitere schaltet der Administrator im **App-Store** mit einem Klick ein – und wieder aus, ohne dass Daten verloren gehen. Viele Apps erscheinen zusätzlich als **Reiter im Projekt** (z. B. Einkauf, Verkauf, Service, Qualität) und zeigen dort nur die Einträge dieses Projekts; die Gesamtübersicht über alle Projekte bleibt in der Seitenleiste.

![App-Store](docs/screenshots/30-app-store.png)

| Bereich | Apps |
|---|---|
| **Projekte** *(immer dabei)* | Automatische Projektnummern (`0100`, Teilprojekte `0100-A`), Kanban, Aufgabenliste, Gantt mit Abhängigkeiten, Whiteboard, Dateien mit Versionen und Freigabelinks, Office im Browser, Abschlussbericht |
| **Zusammenarbeit** | Kalender mit Outlook-/Google-Abgleich, Schwarzes Brett mit Marktplatz, Formulare und Umfragen, Mindmaps nach dem Vorbild von FreeMind (Symbole, Wolken, Pfeile, Attribute, Erinnerungen, Export und Import als .mm) |
| **Kommunikation** | Chat und Videoanrufe, Meetings mit Gast-Link und Warteraum, Telefonie über die Telefonanlage, E-Mail mit Einrichtungsassistent (netcup, IONOS, Gmail, Microsoft 365 u. v. m.), mehreren Postfächern, HTML-Signaturen, Adressbuch mit Abteilungsgruppen und Projektzuordnung |
| **Kunden & Verkauf** | CRM mit Angeboten, Rechnungen als E-Rechnung (ZUGFeRD/XRechnung) und Reklamationen, Kalkulation, Kundenanfragen (Tickets), Wartungsverträge mit automatischer Rechnung, Terminbuchung per Link, Messen und Veranstaltungen, E-Signatur |
| **Produktion & Service** | Instandhaltung mit Störmeldung per QR-Code, Qualität (Prüfpläne, Messmittel, 8D), Fertigungsaufträge, Service-Einsätze mit Unterschrift des Kunden |
| **Technik** | CAD-Bridge für SolidWorks (Nummern, Speichermaske, Aus-/Einchecken, Stücklisten, Freigabe mit PDF/DXF/STEP), PCB-Bridge für KiCad, Änderungsmanagement, 3D-Ansicht im Browser mit Schnitt und Messen (auch native SolidWorks-, Inventor-, Solid-Edge- und CATIA-Dateien über einen CAD-Arbeitsplatz) |
| **Lager & Material** | Einkauf mit Lagerbestellungen und Wareneingang (Lieferschein, Charge, Seriennummer, Verlauf je Position), Lager mit Lagerorten und Chargen, Inventar mit Prüfterminen, Ressourcen (Räume, Fahrzeuge, Geräte), Fuhrpark mit Fahrtenbuch |
| **Personal** | Zeiterfassung mit gesetzlichen Regeln, Urlaub, Lohnvorbereitung für Steuerberater / DATEV (Lohnsteuer nach PAP 2026 & SV, ohne ELSTER/DEÜV-Meldungen), Spesen, Einsatzplanung, Personalakte mit Bewerbungen, Unterweisungen mit Nachweis |
| **Finanzen** | Eingangsrechnungen mit Freigabe, Kontoauszug-Abgleich, Zahlungslauf, Mahnwesen, DATEV-Übergabe, CO₂-Bilanz |
| **Wissen & Organisation** | Notizen, Wissensdatenbank, KVP-Ideenbox, Freigaben (Anträge), Auswertungen mit Diagrammen, eigene Felder, KI-Assistent (lokal oder extern) |
| **Betrieb** | Verschlüsselte Nacht-Sicherung, Wiederherstellung mit Duplikaterkennung, Ein-Klick-Aktualisierung, revisionssicheres Änderungsprotokoll, Firmen-Login (Active Directory / LDAP & OpenID Connect SSO), strikter Offline-Modus, Strg + K-Blitzsuche, Hell- und Dunkelmodus, isolierte Plugins (Sandbox) und Webhooks |

## Bildschirmfotos

Alle Bilder zeigen erfundene Beispieldaten.

| | |
|---|---|
| ![Schreibtisch](docs/screenshots/02-schreibtisch.png) **Mein Schreibtisch** – Stempeluhr, eigene Aufgaben und Favoriten auf einen Blick | ![Gantt](docs/screenshots/05-gantt.png) **Gantt-Diagramm** – Balken ziehen verschiebt Termine, Pfeile zeigen Abhängigkeiten |
| ![Aufgabe](docs/screenshots/04-aufgabe.png) **Aufgabe** – alle Details in einem Fenster von rechts, mit Kommentaren und Verlauf | ![Dateien](docs/screenshots/06-dateien.png) **Dateien** – Versionen, Sperren und Freigaben für Externe |
| ![CAD-Zentrale](docs/screenshots/07-cad-zentrale.png) **CAD-Zentrale** – alle Teile und Baugruppen mit Status und Sperren | ![Stückliste](docs/screenshots/08-cad-stueckliste.png) **Stückliste** – direkt aus SolidWorks übernommen, als Excel exportierbar |
| ![Ressourcen](docs/screenshots/09-ressourcen.png) **Ressourcen** – Belegungsplan für Räume, Fahrzeuge und Geräte | ![Buchen](docs/screenshots/10-ressource-buchen.png) **Buchen** – zeigt sofort, ob frei ist, und schlägt Alternativen vor |
| ![Zeiterfassung](docs/screenshots/11-zeiterfassung.png) **Zeiterfassung** – Stempeluhr und Wochenübersicht | ![Teamkalender](docs/screenshots/12-teamkalender.png) **Teamkalender** – wer wann da ist, ohne Gründe zu verraten |
| ![Chat](docs/screenshots/13-chat.png) **Projekt-Chat** – mit Anhängen, Erwähnungen und Videoanruf | ![KVP](docs/screenshots/14-kvp.png) **KVP-Ideenbox** – Verbesserungsvorschläge mit Einsparpotenzial |
| ![Blitzsuche](docs/screenshots/15-blitzsuche.png) **Blitzsuche** – Strg + K findet Projekte, Teile, Aufgaben, Dateien und Kollegen | ![Symbole](docs/screenshots/16-teams-symbol.png) **Symbol und Farbe** – für jedes Projekt und Team |
| ![Einsatzplanung](docs/screenshots/31-einsatzplanung.png) **Einsatzplanung** – Schichten per Klick, offene Schichten übernehmen | ![Service-Einsatz](docs/screenshots/32-service-einsatz.png) **Service-Einsatz** – Bericht vor Ort mit Unterschrift des Kunden |
| ![Kundenanfragen](docs/screenshots/33-kundenanfragen.png) **Kundenanfragen** – Tickets mit Antwortzeiten | ![Auswertungen](docs/screenshots/34-auswertungen.png) **Auswertungen** – eigene Berichte und Diagramme |
| ![Nachhaltigkeit](docs/screenshots/35-nachhaltigkeit.png) **Nachhaltigkeit** – CO₂-Bilanz nach Scope 1 bis 3 | ![Freigaben](docs/screenshots/36-freigaben.png) **Freigaben** – Anträge mit mehrstufiger Genehmigung |
| ![Fuhrpark](docs/screenshots/37-fuhrpark.png) **Fuhrpark** – Fahrzeuge, Kosten und Termine | ![E-Signatur](docs/screenshots/38-e-signatur.png) **E-Signatur** – Kunden unterschreiben im Browser |
| ![Verkauf im Projekt](docs/screenshots/39-projekt-verkauf.png) **Verkauf im Projekt** – Angebote, Rechnungen und Reklamationen nur dieses Projekts | ![Einkauf im Projekt](docs/screenshots/40-projekt-einkauf.png) **Einkauf im Projekt** – Bestellungen mit Status, Liefertermin und Lagerartikel |
| ![Einkauf nach Projekt](docs/screenshots/41-einkauf-nach-projekt.png) **Einkauf gesamt** – alle Bestellungen nach Projekt geordnet, Lagerbestellungen extra | ![Wareneingang](docs/screenshots/42-wareneingang.png) **Wareneingang** – mit Lieferschein und Seriennummern ins Lager oder direkt ins Projekt |
| ![3D-Ansicht](docs/screenshots/43-3d-ansicht.png) **3D-Ansicht** – im selben Fenster drehen, schneiden und messen | ![Mindmap](docs/screenshots/44-mindmap.png) **Mindmaps** – Symbole, Wolken, Pfeile und Attribute wie in FreeMind |
| ![Postfach](docs/screenshots/45-postfach.png) **Postfach** – mehrere E-Mail-Konten, Unterhaltungen und Projektzuordnung | ![E-Mail-Assistent](docs/screenshots/46-e-mail-assistent.png) **E-Mail-Assistent** – Anbieter-Erkennung, OAuth (Microsoft/Google) und Live-Test |
| ![Signatur](docs/screenshots/47-signatur.png) **HTML-Signaturen** – mit Platzhaltern, Logo und Firmen-Signatur | ![Adressbuch](docs/screenshots/48-adressbuch.png) **Adressbuch** – CRM-Kontakte, Mitarbeiter und Abteilungsgruppen |
| ![E-Mail schreiben](docs/screenshots/49-e-mail-schreiben.png) **E-Mail schreiben** – Empfänger-Chips, Anhänge und automatischer Postausgang | ![Reiter ausblenden](docs/screenshots/50-reiter-ausblenden.png) **Projekt-Reiter** – individuell sortieren, ausblenden und erweitern |
| ![Dunkelmodus](docs/screenshots/21-dunkel-kanban.png) **Dunkelmodus** – folgt auf Wunsch automatisch dem Betriebssystem | ![Anmeldung](docs/screenshots/01-anmeldung.png) **Anmeldung** – mit Firmenname, LDAP oder OIDC SSO |

## Installation

**Sie brauchen:** einen Rechner mit Debian, Ubuntu oder Raspberry Pi OS (eigener Server, Cloud-Server, virtuelle Maschine oder Proxmox-Container), 2 GB Arbeitsspeicher oder mehr und Internet für die Installation.

**Ein Befehl genügt:**

```sh
curl -fsSL https://raw.githubusercontent.com/loe17/AperioPlan/main/install.sh | bash
```

Als root wie oben, als normaler Benutzer mit `| sudo bash` am Ende. Oder Schritt für Schritt:

```sh
sudo git clone https://github.com/loe17/AperioPlan.git /opt/aperioplan
cd /opt/aperioplan
sudo ./install.sh
```

Das Installationsskript fragt alles Nötige ab und erklärt jeden Schritt:

1. **Prüft das System** – Administratorrechte, Betriebssystem, virtuelle Maschine oder Container.
2. **Installiert fehlende Programme** – nach Rückfrage, z. B. Docker.
3. **Erzeugt die Zugangsschlüssel** – Datenbank-Passwort und Sicherungsschlüssel.
4. **Fragt, wie AperioPlan erreichbar sein soll** – im lokalen Netz oder über eine Internet-Adresse (siehe nächster Abschnitt).
5. **Startet alles** und prüft, ob AperioPlan antwortet.
6. **Zeigt eine Übersicht** mit allen Adressen und dem Sicherungsschlüssel.

```
====================================================================
               AperioPlan erfolgreich gestartet!
====================================================================
Die Web-Oberfläche ist unter folgenden Adressen erreichbar:
  -> Im lokalen Netz (mDNS):
     https://aperioplan.local
  -> Über die Server-IP:
     https://192.168.1.20

Erste Anmeldung:  Benutzer admin / <zufällig erzeugtes Erstpasswort> (wird sofort geändert)
```

Danach im Browser die angezeigte Adresse öffnen, mit **admin** und dem angezeigten Erstpasswort anmelden und sofort ein eigenes Passwort vergeben.

> **Wichtig:** Den angezeigten **BACKUP_KEY** und **APP_MASTER_KEY** (in `.env`) sicher aufbewahren (ausdrucken oder im Passwort-Tresor). Ohne diese Schlüssel lassen sich Sicherungen bzw. gespeicherte Zugangsdaten nicht wiederherstellen.

Die Installation kann jederzeit wiederholt werden, etwa um die Adresse zu ändern: `sudo ./install.sh`.

## Verschlüsselte Verbindung (HTTPS)

AperioPlan wird **immer verschlüsselt** aufgerufen – ob im Internet oder nur im Firmennetz. Bei der Installation stehen drei Wege zur Wahl:

| Weg | Adresse | Zertifikat | Gut für |
|---|---|---|---|
| **1 – Lokales Netz** | `https://aperioplan.local`, `https://<Server-IP>` | eigenes AperioPlan-Zertifikat | schnell starten, kein Konto nötig |
| **2 – Lokales Netz mit eigener Domain** | z. B. `https://musterfirma.duckdns.org` | **Let's Encrypt** | Firmennetz ohne Browser-Warnung, Server bleibt unsichtbar fürs Internet |
| **3 – Internet-Domain** | z. B. `https://plan.firma.de` | **Let's Encrypt** | Zugriff von unterwegs |

**Warum gibt es Weg 1 überhaupt?** Let's Encrypt stellt nur Zertifikate für Namen aus, die im Internet eindeutig sind. Für `aperioplan.local` oder `192.168.1.20` ist das nicht möglich. Bei Weg 1 erzeugt AperioPlan deshalb ein eigenes Zertifikat. Damit der Browser nicht warnt, wird es einmal pro Rechner hinterlegt – die Datei gibt es unter `http://aperioplan.local/zertifikat.crt`.

**Weg 2** verbindet das Beste aus beiden: Eine eigene (auch kostenlose) Domain zeigt auf die interne Adresse, und Let's Encrypt prüft über den DNS-Anbieter, dass sie Ihnen gehört. Unterstützt werden DuckDNS (kostenlos), Cloudflare, Hetzner und IONOS.

Bei Weg 2 und 3 holt AperioPlan das Zertifikat automatisch und erneuert es vor Ablauf. Einzelheiten im [Administrator-Handbuch, Abschnitt 4](docs/ADMINISTRATOR.md#4-erreichbarkeit-und-https-zertifikat).

## Bedienung im Alltag

* **Seitenleiste links:** Schreibtisch, Teams mit ihren Projekten und alle Werkzeuge.
* **Strg + K** öffnet die Blitzsuche – zwei Buchstaben genügen.
* **Ein Klick** auf eine Aufgabe, ein Teil oder eine Buchung öffnet rechts die Details.
* **Version unten links** – ein Klick zeigt, was neu ist.

Die ausführliche Anleitung für alle Mitarbeiter steht im [Anwender-Handbuch](docs/ANWENDER.md).

## Aktualisieren

**Einstellungen → Aktualisierung → Prüfen → Jetzt aktualisieren.** Vorher wird automatisch eine Sicherung erstellt; Daten, Dateien und Einstellungen bleiben erhalten.

Von Hand im Programmordner:

```sh
sudo git pull && sudo docker compose up -d --build
```

> **Von 0.1.x auf 0.2.0:** Bisher genutzte Werkzeuge bleiben eingeschaltet. Die neuen Apps stehen im App-Store bereit und erscheinen erst, wenn der Administrator sie installiert.
>
> **Von 0.2.x auf 0.3.0:** Bestehende Projekte bekommen die Reiter **Verkauf** und **Mindmaps** (wo die Apps installiert sind) – bisher waren Rechnungen und Mindmaps dort fest eingeblendet. Weitere App-Reiter blendet die Projektleitung mit **＋** ein. Der 3D-Viewer ist keine eigene App mehr. Wer wieder auf 0.2.x wechselt, verliert keine Daten: Die neuen Reiter, Lagerbestellungen und die Mindmap-Formatierung werden dort nur nicht angezeigt.
>
> **Von 0.3.x auf 0.4.0:** Eingerichtete Postfächer bleiben erhalten; die bisherige Signatur wird zur Signatur „Standard“. Der Eintrag **Posteingang** im Schreibtisch entfällt – Benachrichtigungen stehen unter der Glocke. Wer Microsoft 365 nutzt, richtet unter **Einstellungen → E-Mail-Anmeldung** die Anmeldung mit Microsoft ein. Zurück auf 0.3.x geht ohne Datenverlust: Dort erscheinen nur das Hauptpostfach und dessen Standard-Signatur; weitere Postfächer, Postausgang, Werkzeug-Favoriten und ausgeblendete Reiter werden dort nur nicht angezeigt.
>
> **Von 0.4.x auf 0.5.0:** Alle Datenbank-Erweiterungen (Aufgaben-Checklisten, OIDC-SSO, bereichsgebundene API-Schlüssel) sind rein additiv – ein Rückwechsel auf 0.4.x bleibt ohne Datenverlust möglich. Neu sind unter anderem die **MIT-Lizenz**, der strikte **Offline-/Air-Gap-Modus**, **OpenID Connect (OIDC SSO)**, die **isolierte Plugin-Sandbox**, **Aufgaben-Checklisten** sowie die kategorisierte **43-App-Seitenleiste** mit Filter. Empfohlen: in `.env` einen eigenen `APP_MASTER_KEY` hinterlegen (Details in `.env.example` und im Administrator-Handbuch). Das Lohnmodul ist jetzt eindeutig als **Lohnvorbereitung (Steuerberater / DATEV)** gekennzeichnet.

## Deinstallieren

AperioPlan lässt sich mit einem Befehl vollständig entfernen (mit Sicherheitsabfrage `ENTFERNEN`; für unbeaufsichtigte Skripte `--sofort` ergänzen):

```sh
curl -fsSL https://raw.githubusercontent.com/loe17/AperioPlan/main/uninstall.sh | bash
```

(Als normaler Benutzer statt als root: `… | sudo bash`.)

Das Skript

1. **findet die Installation selbst** – auch wenn sie in einem anderen Ordner liegt,
2. **fragt zur Sicherheit nach** (`ENTFERNEN` eintippen; entfällt mit `--sofort`),
3. **legt automatisch eine Abschlusssicherung an** – Datenbank, Projektdateien, Sicherungen und Einstellungen im geschützten Ordner `aperioplan-abschluss-<Datum>` im Benutzerordner (bricht ab, falls die Sicherung fehlschlägt),
4. **entfernt** alle AperioPlan-Dienste, die Datenbank, die Zertifikate, die Programmabbilder, den Dienst für `aperioplan.local` und den Programmordner.

Daten auf Netzlaufwerken und Docker selbst bleiben erhalten. Wer auch das entfernen möchte, hängt Schalter an:

| Schalter | Wirkung |
|---|---|
| `--ohne-sicherung` | keine Abschlusssicherung |
| `--mit-daten` | auch Projektdateien und Sicherungen auf Netzlaufwerken löschen |
| `--mit-docker` | Docker selbst ebenfalls deinstallieren |
| `--sofort` | ohne interaktive Bestätigung |

Beispiel: `curl -fsSL https://raw.githubusercontent.com/loe17/AperioPlan/main/uninstall.sh | bash -s -- --mit-docker --sofort`

## Handbücher

* [Administrator-Handbuch](docs/ADMINISTRATOR.md) – Installation, HTTPS, App-Store und Einrichtung der Apps, Netzlaufwerk, Firmen-Login, Sicherung, Aktualisierung, Deinstallation
* [Anwender-Handbuch](docs/ANWENDER.md) – Projekte, Aufgaben, Dateien, CAD, Zeiten, Urlaub, Chat und alle Apps
* [Entwickler-Handbuch](docs/ENTWICKLER.md) – Schnittstelle (REST-API), neue App hinzufügen, Echtzeit, Symbole, Plugins, Webhooks
* [CAD-Wächter](cad-bridge/README.md) – SolidWorks-Add-in, Export-Dienst, Kommandozeile
* [Testplan und Ergebnisse](docs/TESTPLAN.md)

## Für Entwickler

| Bereich | Technik |
|---|---|
| Web-Oberfläche | TypeScript, React, Vite |
| Server | TypeScript, Node.js, Fastify |
| Datenbank | PostgreSQL |
| CAD-Wächter (SolidWorks) | C# / .NET |
| Bereitstellung | Docker Compose, Caddy (HTTPS), Autoheal |

```sh
corepack enable
pnpm install
pnpm dev                                    # Server :3000 und Oberfläche :5173
pnpm test                                   # Server-Tests (Datenbank aperio_test)
node e2e/testplan.mjs                       # Browser-Test auf frischer Instanz
node e2e/screenshots.mjs                    # Bildschirmfotos neu erzeugen
```

```
shared/      gemeinsame Fachlogik (Nummern, Apps, Lohnsteuer, Versionsprotokoll)
server/      Server (REST-API, Echtzeit, Sicherung, Planer)
web/         Web-Oberfläche
cad-bridge/  CAD-Wächter für SolidWorks (C#)
deploy/      Webserver-Vorlage, DNS-Erweiterung, Updater
docs/        Handbücher, Logo, Bildschirmfotos
```

**Fremde Quellen:** Die Lohnsteuer folgt dem amtlichen Programmablaufplan 2026 des Bundesfinanzministeriums; die Prüffälle stammen aus [canida-software/lohnsteuer](https://github.com/canida-software/lohnsteuer) (MIT-Lizenz, siehe `shared/test/fixtures/LICENSE-lohnsteuer.txt`). CO₂-Faktoren: Umweltbundesamt und BAFA/KfW-Merkblatt „CO₂-Faktoren“.

## Lizenz

AperioPlan steht vollständig unter der **MIT-Lizenz** (siehe [LICENSE](LICENSE)). Alle mitgelieferten Apps sind ohne Lizenzmodell oder Funktionssperren frei nutzbar.
