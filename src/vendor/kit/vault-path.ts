// vendored from obsidian-kit@0.171.0, src/pure/vault-path.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Vault-relative Pfade fügen und zerlegen — obsidian-frei, in Node testbar (PROF-OBS-03/04).
 *  Genau die drei Rechnungen, die im Ausgabe-Pfad jedes Export-Plugins vorkommen: Ordner
 *  normalisieren, Ordner + Dateiname fügen, Elternordner eines fertigen Pfads bestimmen.
 *
 *  Kanonische Quelle: `obsidian-paperize/src/obsidian/output.ts` `joinPath` (2026-07-11,
 *  191a004). Beim Heben ins Kit (2026-08-19) lag derselbe Rumpf in fünf Repos:
 *    obsidian-paperize/src/obsidian/output.ts:24     (2026-07-11)  byte-identisch
 *    epub-exporter/src/core/output-path.ts:11        (2026-07-19)  byte-identisch
 *    apple-health/src/core/export-path.ts:14         (2026-07-28)  byte-identisch
 *    audio-interface/src/core/file-naming.ts:26      (2026-08-15)  `joinVaultPath`, semantisch gleich
 *    obsidian-letterhead/src/obsidian/output.ts:31   (2026-07-20)  ABWEICHEND, siehe unten
 *  Der Name `joinVaultPath` kommt von audio-interface: er sagt, in welchem Namensraum der
 *  Pfad gilt (Vault, nicht Dateisystem) — `joinPath` sagt das nicht.
 *
 *  ⚠️ Zusammengeführt wurde die Mehrheits-Semantik, NICHT letterheads Fassung — die strippt
 *  nur SCHLIESSENDE Slashes (`/\/+$/`). Das ist als übersehene ältere Linie belegt, nicht als
 *  Entscheidung: kein Test pinnt sie (letterheads einziger Slash-Test deckt den trailing-Fall
 *  ab), kein Kommentar erwähnt sie, und der anlegende Commit (6b21119, 2026-07-20) zählt seine
 *  „zwei bewussten Abweichungen von paperize" ausdrücklich auf — der Regex steht nicht dabei.
 *  Ihr Rumpf stammt aus einem Inline-Ausdruck vom 2026-07-12, der nur auf `file.parent.path`
 *  lief, wo ein führender Slash gar nicht vorkommt. Kein heutiges letterhead-Ergebnis ändert
 *  sich durch die Vereinheitlichung (`'/'` und `'Export/PDF/'` liefern beide Regexe gleich);
 *  es fällt nur die Falle weg.
 *
 *  ⚠️ Load-bearing, nicht Kosmetik: der Strip der FÜHRENDEN Slashes. paperize (main.ts:135),
 *  epub-exporter (main.ts:139), apple-health (obsidian/tabs/detail.ts:148) und audio-interface
 *  (obsidian/exporter.ts:90) reichen ein Freitext-Einstellungsfeld ROH hierher. `adapter.exists`
 *  /`mkdir`/`writeBinary` erwarten laut obsidian.d.ts einen normalisierten Pfad — `/Export/x.pdf`
 *  ist keiner. Nur letterhead hat den Schutz zusätzlich außen (`normalizePath` an seiner einen
 *  Aufrufstelle, obsidian/main.ts:463) und kam deshalb ohne durch.
 *
 *  Bewusste Erweiterung gegenüber ALLEN fünf Vorlagen: `normalizeVaultDir` wandelt zusätzlich
 *  Backslashes und kollabiert interne Mehrfach-Slashes — das tut Obsidians eigenes
 *  `normalizePath` auch. Gegen die einschlägigen Tests aller fünf Repos durchgerechnet: keiner
 *  wird davon rot. Bewusst NICHT übernommen wurden drei Teile von `normalizePath`: die
 *  NFC-Normalisierung und die NBSP-Wandlung (kein Konsument braucht sie, beide würden
 *  Dateinamen bestehender Nutzer verändern) sowie dessen Rückgabe `"/"` für die Wurzel — hier
 *  ist die Wurzel `""`, weil genau das der Wert ist, den alle fünf Aufrufstellen als „kein
 *  Ordner" behandeln.
 *
 *  Beim Übernehmen zu beachten: dieses Modul normalisiert NUR den Ordner-Anteil. Der
 *  Dateiname wird unverändert durchgereicht — er ist bereits gesäubert, wenn er hier
 *  ankommt (jedes Repo hat dafür sein eigenes `sanitizeBase`/`sanitizeFilename`, das
 *  getrennt behandelt wird). `joinVaultPath` ist deshalb KEIN Ersatz für das Säubern.
 */
import { foldCase } from "./fold-case";

/** Vault-Ordner ohne Slash-Rauschen: Backslashes werden zu `/`, Mehrfach-Slashes kollabiert,
 *  führende und schließende Slashes fallen weg. `null`/`undefined`/`""` und jede reine
 *  Slash-Folge (`"/"`, `"///"`) ergeben `""` — das ist die Vault-Wurzel, nicht ein Fehler.
 *  Der Rückgabewert ist als Präfix für `adapter.exists`/`mkdir` geeignet, sofern man den
 *  Leerstring vorher abfängt (`if (dir && !await adapter.exists(dir)) …`). */
export function normalizeVaultDir(dir: string | null | undefined): string {
  return (dir ?? "").replace(/[\\/]+/g, "/").replace(/^\/+|\/+$/g, "");
}

/** Vergleichsform eines Ordnerpfads: `normalizeVaultDir` plus Unicode-NFC. Obsidians Adapter liefert Pfade in der Form des Dateisystems (macOS: oft NFD),
 *  Einstellungen und Eingaben tragen NFC; nur gleiche Form vergleicht richtig. Für Vergleiche und Mengen von Ordnern, NIE für einen Namen, der auf die
 *  Platte geschrieben wird (der Dateiname soll bleiben, wie der Nutzer ihn tippte). Vorher dreimal gebaut, jedes Mal anders: protocol-droid (diese Form),
 *  docs-mirror `norm` (NFC, `\` zu `/`, Schluss-Schrägstrich weg) und koda-agent `nf` (nur NFC). */
export function canonVaultDir(dir: string | null | undefined): string {
  return normalizeVaultDir(dir).normalize("NFC");
}

/** Vault-relativer Pfad aus Ordner + fertigem Dateinamen (inklusive Endung).
 *  Der Ordner läuft durch `normalizeVaultDir`; Vault-Wurzel (leer oder nur Slashes) ergibt
 *  den blanken Dateinamen ohne führenden Slash. `file` wird UNVERÄNDERT angehängt — es muss
 *  ein nicht-leerer, bereits gesäuberter Name sein (ein leeres `file` liefert einen Pfad mit
 *  Schluss-Slash, und das ist ein Aufrufer-Fehler, kein hier abzufangender Rand). */
export function joinVaultPath(dir: string | null | undefined, file: string): string {
  const d = normalizeVaultDir(dir);
  return d ? `${d}/${file}` : file;
}

/** Ordner-Anteil eines fertigen Vault-Pfads, `""` für eine Datei in der Wurzel.
 *  Erwartet einen bereits normalisierten Pfad (etwa aus `joinVaultPath` oder aus Obsidians
 *  `getAvailablePathForAttachment`) und normalisiert selbst nicht nach.
 *
 *  ⚠️ Bewusst `i < 0 ? "" : slice(0, i)` und nicht `slice(0, lastIndexOf("/"))`: bei einer
 *  Datei ohne `/` ist `lastIndexOf` gleich `-1`, und `slice(0, -1)` schneidet das letzte
 *  Zeichen des DATEINAMENS ab. Aus `Muster GmbH.pdf` wird dann der Phantom-Ordner
 *  `Muster GmbH.pd`, der neben jedem Export in der Vault-Wurzel angelegt wird — genau der
 *  Bug, den obsidian-letterhead am 2026-07-24 von einem echten Gerät zurückgemeldet bekam.
 *  Dieselbe Rechnung stand in vier Schreibweisen in vier Dateien (paperize output.ts:94,
 *  epub-exporter obsidian/output.ts:61 und main.ts:154, letterhead output.ts:122); die drei
 *  anderen trafen den Fall nur zufällig nicht. */
export function vaultDirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/** Wirft, wenn Windows unter diesem Pfad nichts Sichtbares anlegen kann: ein Doppelpunkt trennt dort den Dateinamen von einem NTFS-Datenstrom. Vor jedem Schreiben über `vault.adapter` rufen;
 *  `vault.create` und `fileManager.renameFile` lehnen den Namen selbst ab. `isWindows` ist `Platform.isWin`; auf macOS und Linux ist der Name erlaubt.
 *
 *  Gemessen am 2026-12-25 mit Obsidian 1.16.2 unter Windows (windows-test-runner, Läufe 51692082165 und 51692562578): `adapter.write("12:30.md", …)` meldet Erfolg, im Ordner steht eine leere Datei `12`,
 *  der Text liegt unsichtbar in ihrem Datenstrom. `exists` und Zurücklesen melden trotzdem Erfolg, ein Vergleich nach dem Schreiben findet den Verlust also nicht. */
export function assertWritableName(path: string, isWindows: boolean): void {
  if (isWindows && path.includes(":")) throw new Error(`Windows cannot save a name that contains ":": ${path}`);
}

/** Ist `path` die Ordnernotiz seines Elternordners, also eine Notiz, die wie ihr Ordner heißt (`Projekt/Projekt.md`)? Eine Konvention von Obsidian-Vaults, deshalb hier und nicht in code-kit (Schichtfrage: ck38b, Welle 38).
 *
 *  Regel: Pfad an `/` zerlegen; weniger als zwei Teile (Vault-Wurzel, kein Ordner darüber) → `false`. Der Dateiname verliert ein abschließendes `.md` (Groß/klein egal), jede andere Endung bleibt am Namen (`Projekt/Projekt.canvas` → `false`); ein leerer Name (`a/.md`, `/.md`) → `false`. Sonst vergleicht `foldCase` (code-kit: NFC, dann lower, upper, lower) Datei- und Ordnernamen, so wie ein Dateisystem ohne Groß/klein und ohne Normalform vergleicht (macOS liefert Namen oft in NFD).
 *
 *  Grenzen: Ein Pfad ohne Endung zählt wie mit `.md` (`Projekt/Projekt` → `true`); der Aufrufer reicht Dateipfade, ein Ordner `Projekt/Projekt` wäre sonst auch eine Ordnernotiz. **ß:** `foldCase` macht `ß`, `ẞ`, `ss` und `SS` zu einem Schlüssel, `Straße/STRASSE.md` ist also eine Ordnernotiz. Ob APFS (macOS) und NTFS (Windows) diese beiden Namen ebenso als gleich ansehen, ist ungemessen; die Wahl folgt dem Kit-Schlüssel für Dateisystem-Namen (`folder-scope`), nicht einer Messung.
 *
 *  Herkunft: koda-agent `src/core/tools/list.ts:37` (bestes Exemplar: NFC, Leer-Ausschluss, Wurzel-Ausschluss), vault-rag `src/template_matcher.ts:92` (ohne NFC und ohne Leer-Ausschluss: `/.md` wäre dort `true`, beides Drift). */
export function isFolderNote(path: string): boolean {
  const parts = path.split("/");
  if (parts.length < 2) return false;   // Wurzel; mit dem `?? ""` unten gleichwertig (Mutant `< 1` bleibt grün, gemessen), steht für die Lesbarkeit der Regel
  const file = (parts[parts.length - 1] ?? "").replace(/\.md$/i, "");
  if (file === "") return false;
  return foldCase(file) === foldCase(parts[parts.length - 2] ?? "");
}
