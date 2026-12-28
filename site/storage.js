// What Trinacre remembers, in this browser only. If the browser refuses, it simply forgets.

const PREFIX = "trinacre:"; // Stakelith is published at the same address and keeps its own notes there

export function recall(key) {
  try { return JSON.parse(localStorage.getItem(PREFIX + key)); } catch { return null; }
}

export function remember(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* refused: never mind */ }
}

export function forget(key) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* nothing to erase */ }
}

// The first version gave its notes French names. They are moved once, so nobody has to paste an address again.
try {
  const old = JSON.parse(localStorage.getItem("adresses"));
  if (old?.every(({ reseau, adresse }) => reseau && adresse)) {
    for (const { adresse } of old) {
      const rewards = localStorage.getItem(`recompenses:${adresse}`);
      if (rewards) remember(`rewards:${adresse}`, JSON.parse(rewards));
      localStorage.removeItem(`recompenses:${adresse}`);
    }
    remember("addresses", old.map(({ reseau, adresse }) => ({ chain: reseau, address: adresse })));
    remember("private", localStorage.getItem("prive") === "true");
    const language = localStorage.getItem("langue"); // left in place: Stakelith used it too
    if (["fr", "en"].includes(language)) remember("language", language);
    localStorage.removeItem("adresses");
    localStorage.removeItem("prive");
  }
} catch { /* nothing to move */ }
