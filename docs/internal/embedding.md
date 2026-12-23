---
plugin: llm-endpoint-manager
bereich: internal
summary: "Herausgezogen aus AGENTS.md (CORE-AGENT-15); Lesen, bevor du Presets, die Fähigkeit embedding, den Hinweis .lem-row-embed oder die Migration embeddingOnChatModels anfasst."
---

# Fähigkeit `embedding` und Modelltyp

Herausgezogen aus `AGENTS.md` (CORE-AGENT-15); Lesen, bevor du Presets, die Fähigkeit `embedding`, den Hinweis `.lem-row-embed` oder die Migration `embeddingOnChatModels` anfasst.

- **`embedding` gehört an eine Zeile mit Embedding-Modell, und den Modelltyp sagt der Server, nicht der Name.** Eine Zeile trägt ein Standardmodell; das LM-Studio-Preset setzte bis Welle 33 `embedding` neben ein Chat-Modell, `resolve("embedding")` gab den Endpunkt aus, die Anfrage scheiterte („No models loaded“, 9 Vaults betroffen). Jetzt: Preset nur `chat`+`vision` (die frühere Vorgabe gilt in `capabilitiesForProvider` weiter als „nie angefasst“, `FORMER_PRESET_CAPABILITIES`), der Editor zeigt unter den Fähigkeiten einen roten Hinweis bei Chat-Modell und einen gelben bei „nicht prüfbar“ (`.lem-row-embed`, `syncEmbeddingNote`, Urteil `embeddingVerdict` in `src/vendor/kit-app/llm-endpoint-manager/core/embedding-check.ts`), und `main.ts` nimmt **einmal je Bestand** `embedding` von `openai`-Zeilen, deren Modell LM Studio ausdrücklich als Chat-Modell nennt (`dropEmbeddingOnChatModels`, Abfrage `loadLmStudioModelKind` nur über `/api/v1/models` und `/api/v0/models`, Notice; Marke `migrations.embeddingOnChatModels` in data.json, sie kommt erst, wenn jede gefragte Zeile geantwortet hat, und überlebt den API-Import). Ollama-Zeilen werden nie angefasst: dort ist „Chat“ nur aus der fehlenden Fähigkeit `embedding` in `/api/show` geschlossen, und Ollama bettet mit den meisten Chat-Modellen ein; sie bekommen nur den roten Editor-Hinweis. Die Abfrage ist `fetchModelKind` aus code-kit (`capabilities.ts`, Pin in `tools/kit-sync.json`). Smoke K1–K3. Das Ollama-Preset (chat+embedding) bleibt, bis gemessen ist, was Nutzer dort als Standardmodell eintragen.
