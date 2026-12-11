// vendored from obsidian-kit@0.149.0, src/obsidian/keep-view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Stelle halten, wenn eine Oberfläche neu gezeichnet wird (Einstellungs-Tab mit `update()` bei Floor 1.15.1, jede selbst gebaute Liste mit mehreren Zeilen in
 *  EINEM Block): Scrollposition des nächsten scrollenden Vorfahren und das Feld, in dem der Nutzer war, bleiben. Ohne das springt Obsidian nach dem Neuzeichnen auf
 *  das erste fokussierbare Element der Einstellung (app.js `fc`, Obsidian 1.15.1), am Telefon springt die Seite mit.
 *  Auch die Auswahl im Textfeld (Cursor, markierter Bereich) bleibt: gemerkt vor dem Neuzeichnen, nach dem Fokus auf die Länge des neuen Wertes gekürzt zurückgesetzt (W45).
 *  Herkunft: llm-endpoint-manager `settings-tab.ts` (watchFocus/keepView/restoreView/releaseFocus), 2026-12-02 mit dem Umzug ins Kit herausgelöst. */

/** Ein Feld in einer Zeile, ohne Elementbezug: die n-te Zeile, Beschriftung des Feldes, wievieltes unter gleich beschrifteten und seine Stelle unter allen Feldern
 *  der Zeile (Rückfall: die Beschriftung kann sich mit der Eingabe ändern, etwa wenn sie die URL nennt). */
interface FieldKey { row: number; label: string; nth: number; index: number }
/** Auswahl in einem Textfeld (`selectionStart`, `selectionEnd`): ein Cursor ist eine leere Auswahl. */
interface Selection { start: number; end: number }
/** Was ein Textfeld mit Auswahlbereich kann; `select` und `type="number"` können es nicht (Ententest, siehe `textFieldOf`). */
interface TextField { value: string; selectionStart: number | null; selectionEnd: number | null; setSelectionRange(start: number, end: number): void }
interface Kept { scroller: HTMLElement | null; top: number; field: FieldKey | null; selection: Selection | null }

const FIELD_SELECTOR = "input, select, textarea";
const FIELD_TAGS = ["INPUT", "SELECT", "TEXTAREA"];

export interface ViewKeeper {
  /** Hört am Container mit, welches Feld als Nächstes gemeint ist. Mehrfach rufbar, abonniert wird einmal. */
  watch(): void;
  /** Zeichnet mit `draw` neu: vorher Lage und Feld merken und das aktive Element loslassen, nachher Fokus und Scrollstand zurücksetzen. Felder brauchen ein `aria-label`. */
  redraw(draw: () => void): void;
}

/** `rowSelector` benennt eine Zeile; gemerkt wird (Zeile, Beschriftung, Stelle), nie ein Element, das beim Neuzeichnen stirbt. */
export function createViewKeeper(container: () => HTMLElement, rowSelector: string): ViewKeeper {
  let lastField: FieldKey | null = null;
  let watched = false;

  const rowFields = (): HTMLElement[][] => Array.from(container().querySelectorAll<HTMLElement>(rowSelector))
    .map((r) => Array.from(r.querySelectorAll<HTMLElement>(FIELD_SELECTOR)));

  const fieldKeyOf = (el: HTMLElement | null): FieldKey | null => {
    if (!el || !FIELD_TAGS.includes(String(el.tagName).toUpperCase())) return null;
    const rows = rowFields();
    const row = rows.findIndex((fields) => fields.includes(el));
    const label = el.getAttribute("aria-label");
    if (row < 0 || !label) return null;
    const same = (rows[row] ?? []).filter((f) => f.getAttribute("aria-label") === label);
    return { row, label, nth: Math.max(0, same.indexOf(el)), index: (rows[row] ?? []).indexOf(el) };
  };

  /** Der nächste Vorfahre, der scrollt. `getComputedStyle` des Fensters, in dem das Element lebt: die Einstellungen sind ein eigenes Fenster, das globale `getComputedStyle` wäre das des Hauptfensters. */
  const scrollerOf = (el: HTMLElement): HTMLElement | null => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const overflow = a.ownerDocument?.defaultView?.getComputedStyle(a).overflowY ?? "";
      if (overflow === "auto" || overflow === "scroll") return a;
    }
    return null;
  };

  /** Das Feld zu einem Schlüssel unter den aktuellen Zeilen: dieselbe Suche für das Merken der Auswahl und das Zurückholen des Fokus. */
  const fieldOf = (f: FieldKey): HTMLElement | undefined => {
    const fields = rowFields()[f.row] ?? [];
    return fields.filter((x) => x.getAttribute("aria-label") === f.label)[f.nth] ?? fields[f.index];
  };

  /** Ententest (`setSelectionRange`) statt `instanceof`: die Einstellungen können in einem eigenen Fenster stehen, dessen `HTMLInputElement` ein anderer Konstruktor ist. */
  const textFieldOf = (el: HTMLElement | undefined): (HTMLElement & TextField) | null =>
    el !== undefined && typeof Reflect.get(el, "setSelectionRange") === "function" ? (el as HTMLElement & TextField) : null;

  /** Die Auswahl des Feldes, in dem der Nutzer war; Felder ohne Auswahl (`select`, `type="number"`) liefern `null`. */
  const selectionOf = (el: HTMLElement | undefined): Selection | null => {
    const text = textFieldOf(el);
    if (text === null) return null;
    try {
      const start = text.selectionStart;
      return typeof start === "number" ? { start, end: text.selectionEnd ?? start } : null;
    } catch {
      return null; // type="number" wirft beim Lesen der Auswahl
    }
  };

  const keep = (): Kept => {
    const scroller = scrollerOf(container());
    return { scroller, top: scroller?.scrollTop ?? 0, field: lastField, selection: lastField ? selectionOf(fieldOf(lastField)) : null };
  };

  const restore = (k: Kept): void => {
    const f = k.field;
    if (f) {
      const target = fieldOf(f);
      // preventScroll: der Fokus holt die Zeile nicht in die Fenstermitte, die Lage bleibt, wie der Nutzer sie hatte.
      target?.focus({ preventScroll: true });
      // Ohne das springt der Cursor ans Ende des neuen Feldes; wer mitten in einer URL korrigiert, tippt sonst an der falschen Stelle weiter.
      const sel = k.selection;
      const text = textFieldOf(target);
      if (sel && text !== null) {
        const max = typeof text.value === "string" ? text.value.length : sel.end;
        try { text.setSelectionRange(Math.min(sel.start, max), Math.min(sel.end, max)); } catch { /* kein Auswahlbereich */ }
      }
    }
    // Zuletzt, nach jedem Fokus: ein Fokus kann (iOS) das Fenster verschieben.
    if (k.scroller) k.scroller.scrollTop = k.top;
  };

  /** Lässt das Element los, das gerade Fokus hat, wenn es im Container steckt: Obsidian fokussiert nach dem Neuzeichnen einer Einstellung mit aktivem Element deren erstes fokussierbares Element. */
  const release = (): void => {
    const doc = container().ownerDocument;
    const active = doc?.activeElement as HTMLElement | null | undefined;
    if (active && active !== doc.body && container().contains(active)) active.blur();
  };

  return {
    watch() {
      if (watched) return;
      watched = true;
      const el = container();
      // `focusin` allein reicht nicht: das Übernehmen einer Eingabe (blur des Feldes davor) sperrt alle Felder, noch bevor das nächste den Fokus bekommt; es meldet nie `focusin`.
      // Darum zählt schon der Fingerdruck (`pointerdown`, vor dem blur) und bei Tab das folgende Feld.
      el.addEventListener("focusin", (e: Event) => { lastField = fieldKeyOf(e.target as HTMLElement | null); });
      // Ein Tipp auf etwas anderes als ein Feld beendet die Spur: ein spätes Neuzeichnen holt den Fokus dann nicht zurück.
      el.addEventListener("pointerdown", (e: Event) => { lastField = fieldKeyOf(e.target as HTMLElement | null); }, true);
      el.addEventListener("keydown", (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key !== "Tab") return;
        const flat = rowFields().flat();
        const at = flat.indexOf(ke.target as HTMLElement);
        if (at < 0) return;
        lastField = fieldKeyOf(flat[at + (ke.shiftKey ? -1 : 1)] ?? null);
      }, true);
    },
    redraw(draw) {
      const k = keep();
      release();
      draw();
      restore(k);
    },
  };
}
