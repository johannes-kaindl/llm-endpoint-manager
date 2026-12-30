// vendored from obsidian-kit@0.172.0, src/apps/llm-endpoint-manager/css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { DROPDOWN_MEASURE_CSS } from "../../kit-obsidian/dropdown-measure";
import { COLLAPSIBLE_CSS } from "../../kit-obsidian/collapsible";
import { PROMPT_TEXT_CSS } from "../../kit-obsidian/prompt-text";
/** Das Stylesheet des Managers (Präfix `lem-` plus die Zusatzzeile `okit-ep-extra` der Endpunkt-Liste): nur Theme-Variablen, kein `!important`, kein `:has()`. Das Plugin setzt `styles.css` aus `ENDPOINT_LIST_CSS` und dieser Konstante zusammen (Store-Artefakt). */
export const LLM_ENDPOINT_MANAGER_CSS = DROPDOWN_MEASURE_CSS + COLLAPSIBLE_CSS + PROMPT_TEXT_CSS + `/* Zusatzzeile je Endpunkt (Label, Protokoll, Fähigkeiten, aktiv) — okit-ep-extra kommt aus dem Kit. */
.okit-ep-extra .setting-item { border: none; padding: 4px 0; }
/* Obsidian 1.13+ zieht die Trennlinie jeder Einstellungszeile als ::before (Rand oben, links/rechts eingerückt). In der Zusatzzeile
   eines Endpunkts hing sie an jedem der schmalen Einträge und ergab kurze, ungleich lange Striche über Protokoll und „Aktiv“; die
   Zeilen gehören zusammen und brauchen keine eigene Trennung, den Endpunkt vom nächsten trennt die Linie der Endpunkt-Zeile. */
.setting-group .okit-ep-extra .setting-item:not(.setting-item-heading)::before { content: none; }
.okit-ep-extra .setting-item-name { font-size: var(--font-ui-small); color: var(--text-muted); }
.lem-cap-label { font-size: var(--font-ui-smaller); color: var(--text-muted); }
.lem-cap { display: inline-flex; align-items: center; gap: var(--size-4-2); margin-right: 10px; }
/* Die Kit-Regeln für die Endpunkt-Zeile sind seit 0.43.0 Kindselektoren (.okit-ep-row > …) und treffen
   die verschachtelten Zusatzzeilen nicht mehr; der frühere Rückbau (display: block auf den Info-Block,
   width: auto auf das Control) ist damit überflüssig. */
.okit-ep-extra .setting-item { flex-wrap: wrap; gap: var(--size-4-2); }
/* Die Fähigkeiten-Beschriftung ist ein ganzer Satz — eigene Zeile über den vier Schaltern statt
   daneben gequetscht (schmales Fenster, Screenshot 2026-09-25). */
.okit-ep-extra .setting-item.lem-cap-row .setting-item-info { flex: 1 1 100%; text-align: left; }
.okit-ep-extra .setting-item.lem-cap-row .setting-item-control { flex-wrap: wrap; justify-content: flex-start; }
.lem-row-warn { flex: 0 0 100%; font-size: var(--font-ui-small); color: var(--text-warning); }
.lem-row-warn:empty, .lem-row-note:empty { display: none; }
/* Hinweis zu embedding an einem Modell: Chat-Modell laut Server rot, nicht prüfbar gelb. */
.lem-row-embed { flex: 0 0 100%; font-size: var(--font-ui-small); color: var(--text-warning); }
.lem-row-embed.is-mismatch { color: var(--text-error); }
.lem-row-embed:empty { display: none; }

/* Modelltabelle: Familie-Dropdown + Alias-Textfeld je Zeile. Ohne Mindestbreite schneidet der
   Platzhalter „Andere Schreibweise von" ab (gemessen 2026-09-23, Screenshot der Settings-UI) —
   das Textfeld braucht mehr Raum als der Standard-Flex eines Setting-Controls ihm gibt. */
.lem-models-list .setting-item-control input[type="text"] {
  flex: 1 1 16em;
  min-width: 14em;
}

/* Schlüsselbund-Status und Konsumenten-Leerzustand: Typografie wie die Nachbartexte (Review-Fund 11). */
.lem-keychain-status, .lem-consumers-empty, .lem-row-note { font-size: var(--font-ui-small); color: var(--text-muted); padding: var(--size-4-3) calc(var(--size-4-4) + var(--size-2-2)); }
/* Im Block-Wirt der Kartengruppe gibt SETTING_BODY_HOST_CSS den Seitenabstand (die styles.css des Plugins trägt die Konstante): der eigene käme doppelt. */
.setting-group .okit-setting-body .lem-keychain-status, .setting-group .okit-setting-body .lem-consumers-empty, .setting-group .okit-setting-body .lem-row-note { padding-inline: 0; }

/* Knopfreihe der Vorlagen unter der Endpunkt-Liste: bricht um, statt am rechten Rand abgeschnitten zu werden (sechs Knöpfe seit der Claude-Vorlage). */
.lem-presets .setting-item-control { flex-wrap: wrap; justify-content: flex-start; }
`;
