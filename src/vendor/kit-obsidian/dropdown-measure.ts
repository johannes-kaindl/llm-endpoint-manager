// vendored from obsidian-kit@0.171.0, src/obsidian/dropdown-measure.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Obsidians unsichtbares Messfeld neben jedem Dropdown (`.dropdown.is-measuring`) ist so breit wie sein längster Text und macht die Einstellungsseite am Telefon seitlich verschiebbar.
 *  Links außerhalb zählt es nicht zur Rollbreite. Wortgleich in die `styles.css` des Plugins. Vorbild: svg-studio; am iPhone mit dieser Konstante nicht gemessen. */
export const DROPDOWN_MEASURE_CSS = `.setting-item .dropdown.is-measuring {
  left: -10000px;
  top: 0;
}
`;
