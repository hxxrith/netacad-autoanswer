// Platform detection and configuration.
// Each platform owns: host matching, question scraping, and where the answer UI sits.

const PLATFORMS = {
  netacad: {
    id: "netacad",
    label: "NetAcad",
    hosts: ["netacad.com"],
    match: ["*://*.netacad.com/*"],
    placement: "inline",
    needsAppRoot: true,
  },
  wayground: {
    id: "wayground",
    label: "Wayground (Quizizz)",
    hosts: ["wayground.com", "quizizz.com"],
    match: ["*://*.wayground.com/*", "*://*.quizizz.com/*"],
    placement: "inline",
    needsAppRoot: false,
  },
  googleform: {
    id: "googleform",
    label: "Google Forms",
    hosts: ["docs.google.com"],
    match: ["*://docs.google.com/forms/*"],
    placement: "inline",
    needsAppRoot: false,
  },
  custom: {
    id: "custom",
    label: "Custom (any page)",
    hosts: [],
    match: ["<all_urls>"],
    placement: "edge",
    needsAppRoot: false,
  },
};

const DEFAULT_PLATFORM = "custom";

function platformForHost(hostname) {
  const host = (hostname || "").toLowerCase();
  for (const p of Object.values(PLATFORMS)) {
    for (const suffix of p.hosts) {
      if (host === suffix || host.endsWith("." + suffix)) return p.id;
    }
  }
  return DEFAULT_PLATFORM;
}

async function getEffectivePlatform() {
  const stored = await chrome.storage.sync.get([
    "platformMode",
    "platformOverride",
  ]);
  const detected = platformForHost(location.hostname);
  if (stored.platformMode === "auto") return detected;
  if (stored.platformOverride && PLATFORMS[stored.platformOverride]) {
    return stored.platformOverride;
  }
  return detected;
}

async function getPlacement(platformId) {
  const stored = await chrome.storage.sync.get([
    "placement",
    "edgeSide",
    "edgeWidth",
  ]);
  const platform = PLATFORMS[platformId] || PLATFORMS.custom;
  return {
    placement: stored.placement || platform.placement,
    edgeSide: stored.edgeSide || "right",
    edgeWidth: stored.edgeWidth || 360,
  };
}

// Exposed globally to every content script.
window.SS_PLATFORMS = PLATFORMS;
window.ssPlatformForHost = platformForHost;
window.ssGetEffectivePlatform = getEffectivePlatform;
window.ssGetPlacement = getPlacement;
