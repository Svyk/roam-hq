import { createLifecycle } from "./lifecycle.js";
import { createSettingsPanel, initializeSettings } from "./settings.js";
import { installCommands } from "./commands.js";
import { createChipController } from "./chip.js";
import { createHqExtensionTools, installHqExtensionTools } from "./extension-tools.js";

let activeLifecycle = null;

export async function onload({ extensionAPI, extension }) {
  if (!extensionAPI) throw new TypeError("Roam did not provide extensionAPI");
  if (activeLifecycle) await activeLifecycle.dispose();

  const lifecycle = createLifecycle();
  activeLifecycle = lifecycle;
  const version = extension?.version || "0.1.0";
  const windowLike = typeof window !== "undefined" ? window : undefined;
  const roamAlphaAPI = windowLike?.roamAlphaAPI;
  try {
    await initializeSettings(extensionAPI);
    if (lifecycle.disposed) return async () => {};
    await lifecycle.settingsPanel(extensionAPI, createSettingsPanel());
    if (lifecycle.disposed) return async () => {};
    const chip = createChipController({ extensionAPI, roamAlphaAPI, lifecycle, windowLike });
    await installCommands({ extensionAPI, roamAlphaAPI, lifecycle, chip, version, windowLike });
    if (lifecycle.disposed) return async () => {};
    if (windowLike) {
      lifecycle.add(
        installHqExtensionTools(
          windowLike,
          createHqExtensionTools({ roamAlphaAPI, windowLike, chip, version }),
        ),
      );
    }
    chip.install();
    console.info(`[roam-hq] Loaded v${version}`);
  } catch (error) {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose().catch((cleanupError) => console.error(cleanupError));
    throw error;
  }

  // Roam invokes this cleanup immediately before onunload.
  return async () => {
    if (activeLifecycle === lifecycle) activeLifecycle = null;
    await lifecycle.dispose();
  };
}

export async function onunload() {
  const lifecycle = activeLifecycle;
  activeLifecycle = null;
  if (lifecycle) await lifecycle.dispose();
  console.info("[roam-hq] Unloaded");
}

export default { onload, onunload };
