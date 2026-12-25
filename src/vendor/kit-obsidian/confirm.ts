// vendored from obsidian-kit@0.171.0, src/obsidian/confirm.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { App, ButtonComponent, Modal } from "obsidian";

export interface ConfirmOptions {
  /** Gesetzt → Modal-Titelzeile; weggelassen → titelloser Dialog. */
  title?: string;
  /** Ein Absatz oder mehrere <p>-Zeilen. */
  message: string | string[];
  /** Default "Confirm" — i18n-Plugins reichen t(...) durch (Kit bleibt i18n-frei). */
  confirmLabel?: string;
  /** Default "Cancel". */
  cancelLabel?: string;
  /** Default true → destruktiver Button (s. applyDestructive); false → setCta(). */
  warning?: boolean;
  /** Abbricht der Aufrufer (Stopp-Knopf, Entladen), schließt der offene Dialog und `confirmAction` liefert `false`, nie `true`. Ein schon abgebrochenes Signal öffnet keinen Dialog. */
  signal?: AbortSignal;
}

/** Markiert einen Button destruktiv (`setDestructive`, seit Obsidian 1.13; Floor des Kits ist 1.15.1). Ein Baustein statt eines direkten Aufrufs, damit die Träger bei einem
 *  nächsten Wechsel der API an einer Stelle hängen. */
export function applyDestructive(b: ButtonComponent): ButtonComponent {
  b.setDestructive();
  return b;
}

/** Platz für Obsidians Schließen-Kreuz neben dem Titel: `.modal-title` hält keinen frei, ein langer Titel lief unter das Kreuz. Alle Kit-Dialoge mit Titel tragen die Klasse `okit-titled-modal`;
 *  die Regel gehört wie jede `*_CSS` in die `styles.css` des Plugins. Am Telefon zentriert Obsidian den Titel und kürzt ihn hinter dem Kreuz (gemessen 1.16.2, 390 px: 44 px Überdeckung), dort hält die zweite Regel beide Seiten frei und bricht um. */
export const MODAL_TITLE_CSS = `
body:not(.is-phone) .okit-titled-modal .modal-title { padding-inline-end: var(--size-4-8); }
body.is-phone .okit-titled-modal .modal-title { padding-inline: var(--size-4-16); white-space: normal; text-overflow: clip; overflow-wrap: anywhere; }
`;

/** Bestätigungs-Modal hinter einer Promise-Fassade (REGISTRY „Bestätigungs-Modal", n=5).
 *  Zwei load-bearing Details: finish() nullt den Callback VOR dem Auflösen (Button-Klick +
 *  nachlaufendes onClose lösen sonst doppelt auf bzw. rekursieren über close()), und
 *  onClose() → finish(false) (sonst hängt das Promise bei Esc/Klick-daneben). */
class ConfirmModal extends Modal {
  private done: ((confirmed: boolean) => void) | null;
  private readonly abort = (): void => { this.finish(false); };

  constructor(
    app: App,
    private readonly opts: ConfirmOptions,
    done: (confirmed: boolean) => void,
  ) {
    super(app);
    this.done = done;
  }

  onOpen(): void {
    this.modalEl.addClass("okit-titled-modal");
    if (this.opts.title !== undefined) this.titleEl.setText(this.opts.title);
    const lines = Array.isArray(this.opts.message) ? this.opts.message : [this.opts.message];
    for (const line of lines) this.contentEl.createEl("p", { text: line });
    const warning = this.opts.warning ?? true;
    // Button-Reihenfolge und -Container folgen UI-STANDARD §2 (verbindlich): Cancel links, Bestätigen
    // rechts, beide im nativen modal-button-container statt in einer Setting-Zeile.
    const btns = this.contentEl.createDiv({ cls: "modal-button-container" });
    new ButtonComponent(btns).setButtonText(this.opts.cancelLabel ?? "Cancel").onClick(() => { this.finish(false); });
    const confirmBtn = new ButtonComponent(btns)
      .setButtonText(this.opts.confirmLabel ?? "Confirm")
      .onClick(() => { this.finish(true); });
    if (warning) applyDestructive(confirmBtn);
    else confirmBtn.setCta();
    this.opts.signal?.addEventListener("abort", this.abort);
  }

  onClose(): void {
    this.finish(false);
    this.contentEl.empty();
  }

  private finish(confirmed: boolean): void {
    if (!this.done) return;
    const cb = this.done;
    this.done = null;
    this.opts.signal?.removeEventListener("abort", this.abort);
    cb(confirmed);
    this.close();
  }
}

/** Öffnet den Dialog; resolved true nur bei explizitem Bestätigen (Abbruch über `opts.signal` zählt wie Cancel).
 *  @example if (await confirmAction(app, { message: "Alles löschen?" })) { … } */
export function confirmAction(app: App, opts: ConfirmOptions): Promise<boolean> {
  if (opts.signal?.aborted === true) return Promise.resolve(false);
  return new Promise((resolve) => {
    new ConfirmModal(app, opts, resolve).open();
  });
}
