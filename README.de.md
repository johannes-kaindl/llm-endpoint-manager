# LLM Endpoint Manager

> [🇬🇧 English](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/README.md) · 🇩🇪 Deutsch

**Ein Ort für deine LLM-Endpunkte: URLs, Modelle, Fähigkeiten und API-Tokens im Obsidian-Schlüsselbund — über eine kleine API mit anderen Plugins geteilt.**

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE) [![Docs: CC BY-SA 4.0](https://img.shields.io/badge/docs-CC%20BY--SA%204.0-lightgrey.svg)](LICENSE-DOCS) [![Release](https://img.shields.io/github/v/release/johannes-kaindl/llm-endpoint-manager?label=release)](https://github.com/johannes-kaindl/llm-endpoint-manager/releases) ![Platform](https://img.shields.io/badge/platform-Obsidian%201.16.2%2B%20%C2%B7%20Desktop%20%26%20Mobil-7c3aed)

Sprechen mehrere Plugins in deinem Vault mit Sprachmodellen, fragt normalerweise jedes nach derselben Serveradresse und demselben API-Token. LLM Endpoint Manager ist der eine Ort, an dem du beides nur einmal einträgst. Ein Token aus dem Token-Feld steht nicht in der `data.json` — es liegt im Obsidian-Schlüsselbund. Die Endpunkt-Adresse steht dort im Klartext. Eine neue Adresse mit Benutzername, Passwort oder Schlüssel wird nicht gespeichert, ob du sie eintippst oder ein anderes Plugin sie importiert. Einträge aus früheren Versionen bleiben und zeigen eine Warnung; ihr Schlüssel gehört ins Token-Feld. Andere Plugins erreichen die Endpunkt-Liste über eine kleine API. Er besitzt Endpunkte, Tokens, Modell-Listen und Erreichbarkeits-Prüfungen; Prompts, Rollen und Anfragen mit deinen Inhalten bleiben bei den Plugins, die die API nutzen. Der einzige Prompt, den der Manager selbst sendet, ist eine feste Testfrage, und nur, wenn du an einem Apple-Intelligence-Endpunkt auf **Testlauf starten** klickst.

<p align="center"><img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/hero-clip.webp" width="800" alt="Die Einstellungen von LLM Endpoint Manager: Ein Klick auf die Vorlage LM Studio legt einen Server an, dazu wird ein Modell gewählt, und in einer Notiz schlägt das eigene Plugin Ghostline das nächste Wort in Grau vor."></p>

<p align="center">Eine Vorlage wählen, ein Modell wählen, und andere Plugins können den Server nutzen. Ghostline, von dem das graue Wort kommt, ist ein eigenes Plugin; dort wurde keine Adresse eingetragen. Die Pausen sind zum Lesen geschnitten.</p>

## Features

- **Eine Endpunkt-Liste für alle Plugins** — URL, Protokoll (OpenAI-kompatibel, Ollama, Automatic1111, ComfyUI), Fähigkeiten (`chat`, `embedding`, `vision`, `image`), Standardmodell und ein Schalter je Endpunkt. Die Reihenfolge ist die Priorität: ein Plugin bekommt den ersten aktiven, erreichbaren Endpunkt, der kann, was es braucht.
- **Ein Cloud-Dienst springt nicht ein** — ein Endpunkt mit **Springt nie ein** wird nie als Ersatz für einen darüber benutzt. So wandern Vault-Inhalte nicht an einen externen Dienst, nur weil dein eigener Server aus ist. Neue Claude-Endpunkte haben den Haken.
- **Tokens im Schlüsselbund, nie in deinen Notizen** — das Token-Feld schreibt direkt in den Obsidian-Schlüsselbund. Ohne funktionierenden Schlüsselbund ist das Feld gesperrt und sagt warum; Endpunkte ohne Token funktionieren weiter.
- **Erreichbarkeit live** — jede Zeile zeigt einen Status-Indikator und beim Darüberfahren den Grund (Verbindung abgelehnt, Host nicht gefunden, Zeitüberschreitung, „antwortet, aber nicht wie eine Modell-API", Token abgelehnt). „Verbindungen prüfen“ testet alle Zeilen neu. Eine erreichbare Zeile mit Modell zeigt außerdem die Kontextlänge des Modells („Kontext: geladen N · max M Token“), wenn der Server sie nennt (beim Claude-Endpunkt: „Kontext: max N Token“, gelesen aus der Modellliste der Anthropic-API).
- **Modelltabelle** — je Endpunkt jedes Modell, das der Server meldet, plus die bereits konfigurierten. Setze die **Familie** eines Modells (aus dem Namen wird ein Vorschlag gemacht) und markiere es als **andere Schreibweise** einer zweiten Modell-ID, damit Plugins die ID senden, die du willst.
- **Modellprofile** — Werte für ein oder mehrere Modelle (Temperatur, auch je Aufgabe, Sampling-Werte, Denkstufe, Kontextfenster, Antwortlänge), jeder wahlweise. Ein Profil weist du neben einem Modell zu; Plugins, die Profile kennen, übernehmen die Werte beim Wechsel auf das Modell, und ein im Plugin selbst gesetzter Wert geht vor. „Ins Modellprofil übernehmen“ in einem Plugin füllt nur, was das Profil offen lässt.
- **Backend-Erkennung** — „Erkennen“ erkennt LM Studio, Ollama, Open WebUI oder einen schlichten OpenAI-kompatiblen Server mit rein lesenden Anfragen; es lädt nie ein Modell.
- **Claude API (Anthropic)** — ein Preset legt die Claude API als eigenen Endpunkt-Typ an. Dein Anthropic-Schlüssel kommt in den Schlüsselbund, die Anfrage geht direkt von deinem Gerät an Anthropic (die native Messages-API, Antwort im Strom, Denken als Zusammenfassung). Nur Plugins mit Claude-Unterstützung sehen den Endpunkt; mehrere haben sie schon, darunter lingotuner, Koda, Slide Deck, Transmute, Settings Assistant und Image to Markdown. Siehe [Use the Claude API](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/claude-api.md).
- **Sehen, wer ihn nutzt** — der Einstellungs-Tab listet, welche Plugins in dieser Sitzung nach einem Endpunkt gefragt haben und für welche Fähigkeit.

<img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/endpoints.png" width="820" alt="Die untere Endpunkt-Liste: eine Ollama-Zeile, erreichbar auf Platz 2, eine Zeile Office server mit rotem Indikator, gespeichertem Token und dem Vermerk nicht erreichbar, darunter Hinzufüge-Feld und Preset-Knöpfe LM Studio, Ollama, OpenAI-compatible cloud, Apple Intelligence und Anthropic (Claude API), auf zwei Zeilen umgebrochen, und Check connections">

<img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/models.png" width="820" alt="Die Gruppe Models für einen LM-Studio-Endpunkt: vier Modelle mit Familien-Auswahl, ein Familien-Vorschlag, ein Modell als andere Schreibweise von qwen/qwen3.8-27b und die Backend-Zeile LM Studio mit Detect-Knopf">

<img src="https://raw.githubusercontent.com/johannes-kaindl/llm-endpoint-manager/main/docs/images/consumers.png" width="820" alt="Die Gruppen API tokens und Plugins using these endpoints: der Schlüsselbund-Hinweis und zwei anfragende Plugins, Vault Search für Embedding und Notes Assistant für Chat, je mit Uhrzeit">

## Voraussetzungen

- **Obsidian 1.16.2+** (Desktop und Mobile).
- **Ein erreichbarer Modell-Server** — etwa [LM Studio](https://lmstudio.ai) oder [Ollama](https://ollama.com) auf deinem Rechner, oder eine gehostete OpenAI-kompatible API, wenn du ihr Token einträgst. Neu bei lokalen LLMs? Der **[Setup-Guide für lokale LLMs](https://jkaindl.de/uplink/llm-setup/)** deckt Server-Setup, die Endpunkt-Adresse samt `/v1`-Frage und den Zugriff vom Handy ab.
- **Mindestens ein Plugin, das die API nutzt.** Der Manager läuft für sich, speichert und prüft aber nur Endpunkte — mehr tut er nicht, bis ein anderes Plugin einen anfragt.

## Installation

### Plugin-Katalog (empfohlen)

[AnySource Sideloader](https://git.jkaindl.de/jkaindl/anysource-sideloader) installieren, den Katalog `https://git.jkaindl.de/jkaindl/obsidian-catalog/raw/branch/main/catalog.json` hinzufügen, dort **LLM Endpoint Manager** installieren und unter **Einstellungen → Community-Plugins** aktivieren. Oder lade `llm-endpoint-manager.zip` aus dem Release — es enthält genau diese Dateien — und entpacke es nach `.obsidian/plugins/`; mit `checksums.sha256` prüfst du den Download.

### Manuell

`main.js`, `manifest.json` und `styles.css` aus dem [letzten Release](https://github.com/johannes-kaindl/llm-endpoint-manager/releases) nach `<vault>/.obsidian/plugins/llm-endpoint-manager/` legen und **LLM Endpoint Manager** unter **Einstellungen → Community-Plugins** aktivieren.

### Aus dem Quellcode

```bash
git clone https://github.com/johannes-kaindl/llm-endpoint-manager
cd llm-endpoint-manager && npm install && npm run build
# main.js, manifest.json und styles.css nach <vault>/.obsidian/plugins/llm-endpoint-manager/ kopieren
```

## Verwendung

Das Plugin ergänzt nichts in der Befehlspalette und hat kein Ribbon-Icon; alles passiert unter **Einstellungen → LLM Endpoint Manager**. Für Skripte gibt es einige Befehle an der [Kommandozeile](#kommandozeile). Nur solange sich die Einstellungsdatei nicht lesen lässt, steht in der Befehlspalette **Einstellungsdatei prüfen**, siehe [Troubleshooting](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/troubleshooting.md#the-plugin-has-not-started) (Englisch).

1. Unter **Endpunkte** eine Adresse in das Feld **Endpunkt hinzufügen: http://localhost:1234** tippen und aus dem Feld herausklicken (Zeilen werden gespeichert, sobald ein Feld den Fokus verliert) — oder einen Preset-Knopf klicken (**LM Studio**, **Ollama**, **OpenAI-compatible cloud**, **Apple Intelligence (auf dem Gerät)**, **Anthropic (Claude API)**).
2. **Protokoll** und **Fähigkeiten** der Zeile prüfen. Eine Zeile ohne Fähigkeit ist für jedes Plugin unsichtbar und zeigt eine Warnung.
3. Optional: ein **API-Token (optional)** in die Zeile einfügen. Es geht in den Schlüsselbund; die Zeile zeigt dann **Token gespeichert**.
4. Den Status-Indikator lesen: **erreichbar, Platz 1** heißt, das ist die erste Wahl für ein Plugin (bei der Fähigkeit, die es anfragt); **erreichbar, Platz 2** heißt, ein besserer steht davor. Mit **Zuerst verwenden** änderst du die Reihenfolge.
5. Unter **Modelle** die Modell-Liste je Endpunkt prüfen, bei falschem Vorschlag die **Familie** setzen und mit **Erkennen** das **Backend** ausfüllen.

### Konfiguration

| Einstellung | Wirkung | Standard |
|---|---|---|
| Adresse | Basis-URL des Servers. Ein abschließendes `/v1` wird automatisch entfernt. | — |
| Bezeichnung | Name in diesem Tab und für andere Plugins. | aus der Adresse abgeleitet |
| Protokoll | Wire-Format: OpenAI-kompatibel, Ollama, Automatic1111 (Bild), ComfyUI (Bild), Apple Intelligence (auf dem Gerät), Anthropic (Claude API). | OpenAI-kompatibel |
| Fähigkeiten | `chat`, `embedding`, `vision`, `image` — wozu der Endpunkt taugt. | `chat` (Presets setzen mehr) |
| Aktiv | Deaktivierte Endpunkte bekommt nie ein Plugin. | an |
| Springt nie ein | Der Endpunkt wird nicht als Ersatz für einen darüber mit derselben Fähigkeit benutzt, egal ob der nicht antwortet, ausgeschaltet ist oder ohne Token dasteht. Er wird weiter benutzt, wenn er für eine Fähigkeit der erste in der Liste ist oder du ihn in einem Plugin wählst. | aus; an bei neuen Claude-Endpunkten (vorhandene bleiben, wie sie sind) |
| Unverschlüsselt im Heimnetz erlauben | Erscheint, wenn die Zeile ein Token und eine `http`-Adresse zu einem anderen Gerät hat. Ohne den Schalter wird das Token dorthin nicht gesendet. Wer im Netz mitliest, kann ein so gesendetes Token lesen, deshalb nur für einen Server im eigenen Heimnetz einschalten. | aus |
| API-Token | Im Obsidian-Schlüsselbund, nie in `data.json`. Es gehört zu dem Server, für den es auf diesem Gerät eingegeben wurde; nach einem Wechsel auf einen anderen Server bietet die Zeile „Hier auch verwenden“ an. | keins |
| Standardmodell | Hinweis, den Plugins nutzen dürfen; jedes Plugin entscheidet selbst. | leer |
| Familie (je Modell) | Zu welcher Modellfamilie ein Modell gehört. | aus dem Namen vorgeschlagen |
| Bilder (je Modell) | Ob das Modell Bilder liest: **automatisch**, **ja** oder **nein**. Plugins und Kommandozeile bekommen deine Wahl statt des aus dem Namen abgeleiteten Werts. | automatisch |
| Andere Schreibweise von (je Modell) | Modell-ID, die Plugins stattdessen senden. | leer |
| Backend (je Endpunkt) | Server-Software; entscheidet, welche Anfragewerte (etwa Top K) gesendet werden. Die Vorlagen LM Studio, Ollama und Anthropic setzen es, **Erkennen** füllt es aus. | von der Vorlage, sonst nicht gesetzt |
| Profil (je Modell) | Modellprofil, dessen Werte Plugins für diesen Modellnamen nehmen, auf allen Endpunkten. | keines |

## Kommandozeile

Das Plugin ergänzt Befehle an Obsidians Kommandozeile (sie muss in Obsidians allgemeinen Einstellungen eingeschaltet sein; die Schnittstelle gibt es ab Obsidian 1.12.2, dieses Plugin braucht ohnehin 1.16.2). Aufruf als `obsidian <befehl>`, gegen die laufende Desktop-App, Antworten auf Englisch. `vault=<Name>` steht **vor** dem Befehl und wählt den Vault; ohne die Angabe antwortet ein Vault, der nicht der Standard ist, mit `Error: Command … not found`. Für Skripte `format=json` anhängen und `ok` in der Antwort lesen: Der Exit-Code der CLI ist auch bei einem Fehler 0, ohne `format=json` ist ein Fehler eine Zeile, die mit `Error:` beginnt.

| Befehl | Parameter | Wirkung |
|---|---|---|
| `llm-endpoint-manager:status` | | Nennt die Befehle; Zahl der Endpunkte und der aktiven, ob der Schlüsselbund geht, Tokens ohne Endpunkt und welche Plugins seit dem Start angefragt haben |
| `llm-endpoint-manager:list` | `id=` (allein) oder `capability=`, `transports=`, `limit=` (Standard 50) | Liest die Endpunkte in der Reihenfolge der Priorität. Ohne `transports=` erscheinen alle, auch Claude und Apple Intelligence |
| `llm-endpoint-manager:models` | `id=` (Pflicht), `force`, `limit=` (Standard 200) | Liest die Modell-Liste eines Endpunkts; aus dem Zwischenspeicher der Sitzung, außer mit `force` |
| `llm-endpoint-manager:check` | `id=` (wahlweise) | Fragt jeden Endpunkt, auch ausgeschaltete, ob er antwortet; ohne `id=` nennt er auch den Endpunkt, den ein Plugin für Chat bekäme |
| `llm-endpoint-manager:inspect` | `id=` (Pflicht) | Liest, was der Server über das Standardmodell des Endpunkts sagt: Kontextlänge (geladen und höchstens) und ob es ein Chat- oder ein Embedding-Modell ist, samt Hinweis, wenn **embedding** an einem Chat-Modell angehakt ist |
| `llm-endpoint-manager:move-to-front` | `id=` (Pflicht), `dry-run` | Dasselbe wie **Zuerst verwenden**: ändert die Reihenfolge. Schreibt die Einstellungen des Plugins (`data.json`), keine Notiz |

**Was die App verlässt.** Keine Antwort trägt ein Token. Aus einer Adresse fallen Zugangsdaten vor dem `@`, Abfrage, Anker und Pfadstücke über 24 Zeichen weg. Ein gespeichertes Token oder Zugangsdaten aus einer Adresse, die ein Server zurückschickt, werden maskiert, ebenso Texte, die wie ein Schlüssel aussehen; ein Token unter 8 Zeichen wird in so einem Echo nicht erkannt. `models`, `check` und `inspect` schicken das gespeicherte Token an den Server des Endpunkts, wie der Einstellungs-Tab, und laden kein Modell. `check` speichert nichts; `models` füllt den Modell-Zwischenspeicher der Sitzung.

**Warten.** `models`, `check` und `inspect` warten auf die Server: Jede Anfrage hat eine Frist von 5 Sekunden, der Befehl wartet insgesamt höchstens 60 Sekunden und endet dann mit einem Fehler. Token setzen sowie Endpunkte anlegen, einlesen oder entfernen bleibt in der App.

Die Beispiele stammen aus einem Testlauf gegen einen Platzhalter-Dienst mit erfundenen Endpunkten:

```text
$ obsidian llm-endpoint-manager:list
6 endpoints, in the order of priority.
1. Alpha Dead [dead] http://127.0.0.1:1 (openai; chat; on; no token)
2. Beta [beta] http://127.0.0.1:58815/beta (openai; chat, vision; on; no token; model stand-in-writer)
3. 127.0.0.1:1 [gamma] http://127.0.0.1:1/gamma (openai; chat; off; no token)
4. Delta [delta] http://127.0.0.1:58815/delta (anthropic; chat; on; token missing from the keychain)
5. Slow [slow] http://127.0.0.1:58815/slow (openai; embedding; on; no token)
6. Toggle [toggle] http://127.0.0.1:58815/toggle (openai; image; on; no token)
```

Die gespeicherte Adresse der dritten Zeile trug Zugangsdaten und eine Abfrage; beides wird nicht gezeigt.

```text
$ obsidian llm-endpoint-manager:check id=beta
Beta [beta] answered.
2. Beta [beta] http://127.0.0.1:58815/beta reachable: Connected

$ obsidian llm-endpoint-manager:move-to-front id=beta dry-run format=json
{"contract":1,"ok":true,"command":"llm-endpoint-manager:move-to-front","effect":"none","paths":[],"dry_run":true,"planned":{"effect":"changed","paths":[]},"state_only":true,"data":{"id":"beta","label":"Beta","from_position":2,"to_position":1,"order":["beta","dead","gamma","delta","slow","toggle"]}}

$ obsidian llm-endpoint-manager:models id=gamma format=json
{"contract":1,"ok":false,"command":"llm-endpoint-manager:models","error":{"code":"refused","message":"the endpoint is switched off","hint":"Switch it on in the settings of the plugin."}}
```

## Funktionsweise

Der Manager hält die Endpunkt-Liste in der `data.json` des Plugins und die Tokens aus dem Token-Feld im Obsidian-Schlüsselbund (was in einer Adresse steht, gehört zur Liste). Will ein Plugin mit einem Modell sprechen, fragt es den Manager nach einer Fähigkeit; der prüft die Erreichbarkeit (30 Sekunden zwischengespeichert, damit ein Dutzend Plugins, die nach einem Server fragen, kein Dutzend Anfragen auslösen), geht die Liste in deiner Reihenfolge durch und gibt den ersten aktiven, erreichbaren Endpunkt mit einer gebrauchsfertigen Basis-URL zurück; Endpunkte, die nie einspringen, übergeht er, außer sie sind für die Fähigkeit die ersten. Deine Inhalte sendet er nie; sein einziger Prompt ist die feste Testfrage hinter **Testlauf starten** an einem Apple-Intelligence-Endpunkt. Der Code-Aufbau steht in der [`AGENTS.md`](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/AGENTS.md).

## Dokumentation

- [Doku-Index](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/README.md) (Englisch)
- [Erste Schritte](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/getting-started.md) — von der Installation bis zum ersten funktionierenden Endpunkt (Englisch)
- [Fehlerbehebung](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/docs/troubleshooting.md) — was eine Meldung bedeutet und was zu tun ist (Englisch)

## API

Die API für andere Plugins ist unter [API in der englischen README](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/README.md#api) beschrieben: `app.plugins.plugins["llm-endpoint-manager"].api`, Methoden `list`, `get`, `resolve`, `materialize`, `models`, `importEndpoints`, `on`. Fehler sind Werte, keine Exceptions. **Tokens überqueren die API nie in einer Auflistung** — `list()` und `get()` liefern nur ein `hasSecret`-Flag; nur `resolve()` und `materialize()` geben das Token an einen Aufrufer, der es ausdrücklich für eine Anfrage braucht.

### Sicherheitsgrenze

**Vertrauensmodell.** Jedes installierte Plugin kann `resolve("chat")` aufrufen und bekommt einen Endpunkt samt Token, ohne dich vorher zu fragen. Den Namen `caller`, den ein Plugin mitgibt, nennt es selbst, er wird nicht geprüft; die Liste „Plugins, die diese Endpunkte nutzen“ in den Einstellungen zeigt nur, was Plugins behaupten. Installiere Plugins, denen du vertraust, wie bei jedem Plugin, das deinen Vault lesen kann.

**Tokens überqueren die API nicht in Auflistungen.** `list()` und `get()` liefern nur das Flag `hasSecret`; der Token-Wert gehört nicht zu dieser Form. Nur `resolve()` und `materialize()` geben eine `config` mit Token zurück, und nur an einen Aufrufer, der ausdrücklich eine Anfrage an diesen Endpunkt vorbereitet.

## Mitwirken

Issues und Pull Requests auf [GitHub](https://github.com/johannes-kaindl/llm-endpoint-manager/issues). Test-getrieben (`npm run gate`); siehe [`AGENTS.md`](https://github.com/johannes-kaindl/llm-endpoint-manager/blob/main/AGENTS.md).

## Lizenz

- **Code:** AGPL-3.0-or-later ([`LICENSE`](LICENSE)).
- **Docs/Text:** CC BY-SA 4.0 ([`LICENSE-DOCS`](LICENSE-DOCS)).

Copyright © 2026 Johannes Kaindl.
