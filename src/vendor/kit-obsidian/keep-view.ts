// vendored from obsidian-kit@0.131.0, src/obsidian/keep-view.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Stelle halten, wenn eine Oberfläche neu gezeichnet wird (Einstellungs-Tab mit `update()` bei Floor 1.15.1, jede selbst gebaute Liste mit mehreren Zeilen in
 *  EINEM Block): Scrollposition des nächsten scrollenden Vorfahren und das Feld, in dem der Nutzer war, bleiben. Ohne das springt Obsidian nach dem Neuzeichnen auf
 *  das erste fokussierbare Element der Einstellung (app.js `fc`, Obsidian 1.15.1), am Telefon springt die Seite mit.
 *  Herkunft: llm-endpoint-manager `settings-tab.ts` (watchFocus/keepView/restoreView/releaseFocus), 2026-12-02 mit dem Umzug ins Kit herausgelöst. */

/** Ein Feld in einer Zeile, ohne Elementbezug: die n-te Zeile, Beschriftung des Feldes, wievieltes unter gleich beschrifteten und seine Stelle unter allen Feldern
 *  der Zeile (Rückfall: die Beschriftung kann sich mit der Eingabe ändern, etwa wenn sie die URL nennt). */
interface FieldKey { row: number; label: string; nth: number; index: number }
interface Kept { scroller: HTMLElement | null; top: number; field: FieldKey | null }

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

  const keep = (): Kept => {
    const scroller = scrollerOf(container());
    return { scroller, top: scroller?.scrollTop ?? 0, field: lastField };
  };

  const restore = (k: Kept): void => {
    const f = k.field;
    if (f) {
      const fields = rowFields()[f.row] ?? [];
      const target = fields.filter((x) => x.getAttribute("aria-label") === f.label)[f.nth] ?? fields[f.index];
      // preventScroll: der Fokus holt die Zeile nicht in die Fenstermitte, die Lage bleibt, wie der Nutzer sie hatte.
      target?.focus({ preventScroll: true });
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
