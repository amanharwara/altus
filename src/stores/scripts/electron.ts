import Store from "electron-store";
import { type ScriptStore, ScriptStoreDefaults } from "./common";

export const electronScriptStore = new Store<ScriptStore>({
  name: "scripts",
  defaults: ScriptStoreDefaults(),
});
