export const SETTING_IDS = Object.freeze({
  enabled: "enabled",
  chipLabel: "chip-label",
});

export const SETTING_DEFAULTS = Object.freeze({
  enabled: true,
  chipLabel: "HQ",
});

export async function initializeSettings(extensionAPI) {
  if (extensionAPI.settings.canSet === false) return;
  if (extensionAPI.settings.get(SETTING_IDS.enabled) == null) {
    await extensionAPI.settings.set(SETTING_IDS.enabled, SETTING_DEFAULTS.enabled);
  }
  if (extensionAPI.settings.get(SETTING_IDS.chipLabel) == null) {
    await extensionAPI.settings.set(SETTING_IDS.chipLabel, SETTING_DEFAULTS.chipLabel);
  }
}

export function createSettingsPanel() {
  return {
    tabTitle: "HQ Replica",
    settings: [
      {
        id: SETTING_IDS.enabled,
        name: "Enabled",
        description: "Paint HQ chips on replica TODO blocks.",
        action: { type: "switch" },
      },
      {
        id: SETTING_IDS.chipLabel,
        name: "Chip label",
        description: "Text shown inside the replica chip.",
        action: { type: "input" },
      },
    ],
  };
}
