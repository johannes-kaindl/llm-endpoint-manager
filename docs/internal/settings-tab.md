---
plugin: llm-endpoint-manager
bereich: internal
summary: "Herausgezogen aus AGENTS.md (CORE-AGENT-15); Lesen, bevor du src/vendor/kit-app/llm-endpoint-manager/obsidian/settings-tab.ts (Quelle: obsidian-kit src/apps/llm-endpoint-manager/) oder die Vorlagen-Knopfreihe anfasst."
---

# Einstellungs-Tab: Neuzeichnen, Fokus, Abos

Herausgezogen aus `AGENTS.md` (CORE-AGENT-15); Lesen, bevor du `src/vendor/kit-app/llm-endpoint-manager/obsidian/settings-tab.ts` (Quelle: `obsidian-kit` `src/apps/llm-endpoint-manager/`) oder die Vorlagen-Knopfreihe anfasst.

- **Die Knopfreihe der Vorlagen bricht um** (`.lem-presets` in `styles.css`, die Klasse setzt `renderEndpoints` auf die letzte Zeile, die der Kit-Editor anlegt): mit sechs Knöpfen war der letzte im 1000-px-Fenster abgeschnitten. Der Smoke-Punkt I1 prüft `flex-wrap` und dass alle Knöpfe im Fenster liegen.

- **Ein `api.on("changed")`-Listener abonniert einmal, nicht bei jedem Neuzeichnen.** `notifyChanged` iteriert über eine Kopie der Listener (seit 0.8.0); vorher lief ein Listener, der beim Melden neu abonnierte (Unsubscribe plus `on`), in eine Endlosschleife (Renderer 108 % CPU, Smoke-Timeout, Welle 22). Der Settings-Tab abonniert deshalb in `watchChanges()` nur, wenn noch kein Abo steht; eigene Speicherungen des Tabs laufen über `own()`, damit sie ihn nicht neu zeichnen.

- **Der Tab zeichnet aus `getSettingDefinitions()`; `display()` gibt es seit dem Floor 1.15.1 nicht mehr, Neuzeichnen ist `this.update()` (in `refreshUi`).** Code, der bei jedem Zeichnen laufen muss, gehört an den Render-Haken (`renderEndpoints`). Der Fake-DOM-Test zeichnet die Definitionen mit dem Kit-Walker und bildet `update()` nach (`gezeichnet()` in `tests/settings-tab.test.ts`); die echte Instanz misst der Smoke (J1, J2). Nach dem Übernehmen einer URL oder eines Schlüssels sperrt der Kit-Editor alle Felder beim blur — das angetippte Nachbarfeld meldet nie `focusin`; `refreshUi` merkt das Ziel deshalb bei `pointerdown`/Tab und stellt Scroll und Fokus wieder her (der Neuaufbau selbst bleibt, bis das Kit Zeilen einzeln aktualisiert). Zeichnet Obsidian eine Einstellung neu, in der das aktive Element liegt, fokussiert es danach das erste fokussierbare Element dieser Einstellung (app.js `fc`, 1.15.1) — bei uns das URL-Feld von Zeile 1, weil die ganze Liste eine Einstellung ist (iPhone: Sprung nach oben, Mac hält es nur durch `preventScroll`). `refreshUi` lässt den Fokus deshalb vor dem Neuzeichnen los (`releaseFocus`); Smoke J2 prüft es mit Mutationsprobe.
