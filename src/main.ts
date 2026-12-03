import { Plugin } from "obsidian";
import { mountLlmEndpointManager, type EndpointManagerController, type ManagerApi } from "./vendor/kit-app/llm-endpoint-manager";

/** Alles Fachliche liegt im Kit (`obsidian-kit` `src/apps/llm-endpoint-manager/`, vendort unter `src/vendor/kit-app/`); dieses Plugin ruft nur den Einstieg. */
export default class LlmEndpointManagerPlugin extends Plugin {
  /** Plugin-API v1: Nachbar-Plugins lesen `app.plugins.plugins["llm-endpoint-manager"].api`. Der Einstieg hängt sie an. */
  api?: ManagerApi;
  /** Zustand und Abläufe; GUI-Smoke und README-Bilder lesen sie über `app.plugins.plugins["llm-endpoint-manager"].controller`. */
  controller!: EndpointManagerController;

  async onload(): Promise<void> {
    this.controller = await mountLlmEndpointManager(this);
  }
}
