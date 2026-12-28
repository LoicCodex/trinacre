// The page: what it shows, and what happens when you touch it.
import { CHAINS, TOKENS, recognize, tokensOf } from "./catalog.js";
import { readAddress } from "./chains.js";
import { CURRENCY, REGION, language, t, translatePage } from "./language.js";
import { YEAR, compound, futureValue, groupByDay, layerRadii, perSecond, realYield, rewardsFromRates } from "./math.js";
import { createScene, reducedMotion } from "./scene.js";
import { forget, recall, remember } from "./storage.js";

const $ = (id) => document.getElementById(id);
const NAMES = Object.keys(CHAINS);
const VIEWS = ["pearl", "compare", "time"];
const LAYERS = 30;
const SMALL = matchMedia("(max-width: 899px)");
const AT_HOME = ["127.0.0.1", "localhost"].includes(location.hostname);

let rates;
let addresses = recall("addresses") ?? []; // [{ chain, address }]
const results = new Map(); // address -> { positions, native }, or { error: true }
const page = { chain: "solana", view: "pearl", open: false, adding: false };

// --- Writing numbers and dates -----------------------------------------------------------------

const format = (options) => { const f = new Intl.NumberFormat(REGION, options); return (n) => f.format(n); };
const money = format({ style: "currency", currency: CURRENCY });
const roundMoney = format({ style: "currency", currency: CURRENCY, maximumFractionDigits: 0 });
const percent = format({ style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = format({ notation: "compact", maximumSignificantDigits: 3 });
const precise = format({ maximumSignificantDigits: 3 });
const plain = format({ maximumFractionDigits: 2 });
const quantity = (n, chain) => `${Math.abs(n) < 1 ? precise(n) : plain(n)}\u00a0${CHAINS[chain].unit}`;
const date = (seconds) => new Date(seconds * 1000).toLocaleDateString(REGION, { day: "numeric", month: "long" }).replace(" ", "\u00a0");
const now = () => Date.now() / 1000;
const inMoney = (n, chain) => n * rates.prices[chain][CURRENCY];

/** A small amount keeps its useful digits: €0.0214 and not €0.02. */
function fineMoney(n) {
  return n && n < .1 ? new Intl.NumberFormat(REGION, { style: "currency", currency: CURRENCY, maximumSignificantDigits: 2 }).format(n) : money(n);
}

function countdown(seconds) {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  const two = (n) => String(n).padStart(2, "0");
  if (language === "fr") return h ? `${h}\u00a0h\u00a0${two(m)}` : `${m}\u00a0min\u00a0${two(s)}`;
  return h ? `${h}h\u00a0${two(m)}m` : `${m}m\u00a0${two(s)}s`;
}

/** Creates an element. The text goes through textContent: nothing is ever read as HTML. */
function el(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}
const amount = (text) => el("span", { class: "amount" }, text); // what the eye button hides
const write = (element, text) => { if (element.textContent !== text) element.textContent = text; };

/** Rolls a number until it reaches its new value. */
function rollTo(element, value, toText) {
  const from = element.value ?? 0;
  element.value = value;
  cancelAnimationFrame(element.frame);
  if (reducedMotion || document.hidden) return write(element, toText(value));
  const start = performance.now();
  const step = (here) => {
    const x = Math.min(1, Math.max(0, (here - start) / 700)), part = 1 - (1 - x) ** 4;
    write(element, toText(from + (value - from) * part));
    if (x < 1) element.frame = requestAnimationFrame(step);
  };
  element.frame = requestAnimationFrame(step);
}

// --- What we know about a blockchain -------------------------------------------------------------

/** The yield to put forward: direct staking on Solana, the biggest token elsewhere. */
function reference(chain) {
  if (chain === "solana") return { apy: rates.native.apy, meaning: t("a year with the median validator") };
  const name = chain === "ton" ? "tsTON" : "stETH", { apy, days } = rates.tokens[name];
  return { apy, meaning: t("a year with {platform}, measured over {days} days", { platform: TOKENS[name].platform, days }) };
}

/** Adds up the tracked addresses of a blockchain. null if none of them has any staking. */
function holdings(chain) {
  const known = addresses.filter((a) => a.chain === chain).map((a) => results.get(a.address)).filter((r) => r?.positions);
  let value = 0, perYear = 0;
  const rewards = [];
  let native = false;
  for (const result of known) {
    for (const { name, quantity: n } of result.positions) {
      const token = rates.tokens[name];
      if (!n || !token) continue;
      const worth = n * token.rates.at(-1)[1];
      value += worth;
      perYear += worth * token.apy;
      rewards.push(...rewardsFromRates(n, token.rates));
    }
    if (result.native) {
      native = true;
      const earned = result.native.rewards.map((r) => r.rate);
      const average = earned.reduce((sum, n) => sum + n, 0) / (earned.length || 1);
      value += result.native.value;
      perYear += result.native.value * (earned.length ? compound(average, YEAR / rates.cycles.solana.length) : rates.native.apy);
      rewards.push(...result.native.rewards);
    }
  }
  if (!value) return null;
  return { value, native, apy: perYear / value, rewards: groupByDay(rewards).slice(-LAYERS) };
}

/** Without an address, an example pearl with the real yields. */
function example(chain) {
  const value = CHAINS[chain].example;
  if (chain !== "solana") {
    const { rates: history, apy } = rates.tokens[chain === "ton" ? "tsTON" : "stETH"];
    return { value, apy, rewards: groupByDay(rewardsFromRates(value / history.at(-1)[1], history)).slice(-LAYERS) };
  }
  const { start, length } = rates.cycles.solana, { apy } = rates.native;
  const rewards = Array.from({ length: LAYERS }, (_, i) => ({ date: start - (LAYERS - 1 - i) * length, amount: perSecond(value, apy) * length }));
  return { value, apy, rewards };
}

const current = () => holdings(page.chain) ?? example(page.chain);

/** How far the current cycle has gone. The figures date from this morning, so we count the cycles completed since. */
function cycle(chain) {
  const { start, length } = rates.cycles[chain];
  const elapsed = (((now() - start) % length) + length) % length;
  return { part: elapsed / length, left: length - elapsed };
}

// --- The scene ---------------------------------------------------------------------------------------

const labels = Object.fromEntries(NAMES.map((name) => {
  const button = el("button", { type: "button" }, el("strong"), el("span", {}, CHAINS[name].name));
  button.addEventListener("click", () => go({ chain: name }));
  $("labels").append(button);
  return [name, button];
}));

function layout(w, h) {
  if (SMALL.matches) {
    const r = Math.min(w * .27, h * .17), y = 92 + r * 1.13;
    document.body.style.setProperty("--below-pearl", `${y + r * 1.13}px`);
    return { main: [w / 2, y, r], before: [w * .11, y - r * .9, r * .27], after: [w * .89, y - r * .9, r * .27], thread: [[-20, y - r * 1.5], [w + 20, y - r * 1.5]] };
  }
  const r = Math.min(h * .265, w * .165), x = w * .67, y = h * .47;
  return { main: [x, y, r], before: [w * .905, h * .24, r * .27], after: [w * .905, h * .76, r * .27], thread: [[w * .8, -20], [w * .8, h + 20]] };
}

const scene = createScene($("scene"), NAMES, {
  layout,
  onPick: (chain) => go({ chain }),
  onPearl: () => { if (page.view === "pearl") openPearl(!page.open); },
  onLayer: describeLayer,
  onFrame(places) {
    for (const { name, x, y, r } of places) {
      if (name === page.chain) {
        $("caption").style.transform = `translate(${Math.round(x)}px, ${Math.round(y + r * 1.13 + 12)}px)`;
      } else {
        labels[name].style.transform = SMALL.matches
          ? `translate(${Math.round(x)}px, ${Math.round(y + r + 6)}px) translateX(-50%)`
          : `translate(${Math.round(x - r - 16)}px, ${Math.round(y)}px) translate(-100%, -50%)`;
      }
    }
  },
});
document.body.classList.toggle("no-3d", !scene);

/** Gives the pearl its layers: one per reward, or one per year in the "Over time" tab. */
function shapePearl(regrow) {
  if (!scene) return;
  if (page.view === "time") {
    const { apy } = current();
    // The volume of the pearl follows the value, so its radius follows the cube root
    scene.setLayers(Array.from({ length: 21 }, (_, year) => futureValue(1, apy, year - 20) ** (1 / 3)), { canPoint: false });
    scene.open(true);
    return;
  }
  const { rewards } = current();
  const radii = layerRadii(rewards);
  scene.setLayers(radii, { from: regrow ? radii[0] : null });
  scene.grow(rewards.length ? 1 : radii[0]);
  scene.open(page.open && page.view === "pearl");
}

function openPearl(yes) {
  page.open = yes;
  scene?.open(yes);
  write($("open-pearl"), yes ? t("Close the pearl") : t("Open the pearl"));
  describeLayer(null);
}

let shownLayer = null;
function describeLayer(number) {
  shownLayer = number;
  const reward = page.open && number !== null ? current().rewards[number] : null;
  if (reward) {
    $("layer").replaceChildren(el("strong", {}, date(reward.date)), " ",
      amount(`+${quantity(reward.amount, page.chain)} · ${fineMoney(inMoney(reward.amount, page.chain))}`),
      ...(holdings(page.chain) ? [] : [` (${t("example")})`]));
  } else if (page.open) {
    write($("layer"), t("Point at a layer to see the reward"));
  } else {
    write($("layer"), holdings(page.chain) ? "" : t("Example with {amount}", { amount: quantity(CHAINS[page.chain].example, page.chain) }));
  }
}

// --- The "Pearl" tab ----------------------------------------------------------------------------------

function showPearl() {
  const { chain } = page, h = holdings(chain), mine = addresses.filter((a) => a.chain === chain);
  const failed = mine.some((a) => results.get(a.address)?.error), reading = mine.some((a) => !results.has(a.address));
  const loading = mine.some((a) => results.get(a.address)?.loading);
  write($("chain"), CHAINS[chain].name);
  $("figure").classList.toggle("long", Boolean(h));
  $("figure").classList.toggle("amount", Boolean(h));
  $("details").hidden = !h;
  if (h) {
    $("figure").value = null;
    tickCounter();
    const since = h.rewards.length && date(h.rewards[0].date);
    write($("meaning"), loading ? t("Reading rewards…") : !since ? t("Waiting for the first reward")
      : h.native ? t("earned since {date}, in {n} rewards", { date: since, n: h.rewards.length })
        : t("earned since {date}, with the tokens you hold today", { date: since }));
    const perDay = perSecond(h.value, h.apy) * 86400;
    $("details").replaceChildren(
      ...[[t("Staked"), amount(quantity(h.value, chain)), amount(roundMoney(inMoney(h.value, chain)))],
        [t("Per day"), amount(`+${quantity(perDay, chain)}`), amount(fineMoney(inMoney(perDay, chain)))],
        [t("Yield"), percent(h.apy), t("a year")]].map(([title, big, little]) =>
        el("div", {}, el("dt", {}, title), el("dd", {}, big, el("small", {}, little)))));
  } else {
    const { apy, meaning } = reference(chain);
    rollTo($("figure"), apy, percent);
    write($("meaning"), meaning);
  }

  const message = $("message");
  if (reading) write(message, t("Reading the blockchain…"));
  else if (failed) {
    const again = el("button", { type: "button" }, t("Try again"));
    again.addEventListener("click", () => readAll(true));
    message.replaceChildren(t("The blockchain didn’t answer. Try again in a minute."), " ", again);
  } else if (mine.length && !h) {
    write(message, t("No staking found at this address. Trinacre reads SOL delegated to a validator, and the tokens {tokens}.", { tokens: Object.keys(TOKENS).join(", ") }));
  } else write(message, "");

  $("track").hidden = mine.length > 0 && !page.adding;
  $("addresses").replaceChildren(...mine.map(({ address }) => {
    const short = `${address.slice(0, 4)}…${address.slice(-4)}`, label = t("Stop tracking {address}", { address: short });
    const remove = el("button", { type: "button", "aria-label": label, title: label }, "×");
    remove.addEventListener("click", () => stopTracking(address));
    return el("li", {}, short, remove);
  }));
  if (mine.length && !page.adding) {
    const add = el("button", { type: "button", class: "add" }, t("Add an address"));
    add.addEventListener("click", () => { page.adding = true; showPearl(); $("address").focus(); });
    $("addresses").append(el("li", {}, add));
  }
  $("eye").hidden = !addresses.length;
  describeLayer(shownLayer);
}

/** Ten times a second: the counter of what you earned. The rest of the time, the page computes nothing. */
function tickCounter() {
  const h = page.view === "pearl" && !document.hidden && holdings(page.chain);
  if (!h) return;
  const total = h.rewards.reduce((sum, r) => sum + r.amount, 0);
  const last = h.rewards.at(-1)?.date ?? now();
  // Between two rewards, we move at the average yield, never further than one cycle
  const elapsed = Math.min(now() - last, Math.max(86400, rates.cycles[page.chain].length));
  const earned = inMoney(total + perSecond(h.value, h.apy) * elapsed, page.chain);
  const parts = new Intl.NumberFormat(REGION, { style: "currency", currency: CURRENCY, minimumFractionDigits: 6 }).formatToParts(earned);
  const end = parts.findIndex((p) => p.type === "fraction");
  const text = (list) => list.map((p) => p.value).join("");
  const [big, little] = [text(parts.slice(0, end)) + parts[end].value.slice(0, 2), parts[end].value.slice(2) + text(parts.slice(end + 1))];
  const figure = $("figure");
  if (!figure.querySelector("small")) {
    cancelAnimationFrame(figure.frame);
    figure.replaceChildren(el("span"), el("small"));
  }
  write(figure.firstChild, big);
  write(figure.lastChild, little);
}

let drawnPart = 2; // what the ring shows now
/** Once a second: the time left before the next reward. */
function tickCycle() {
  if (document.hidden || page.view !== "pearl") return;
  const { part, left } = cycle(page.chain), time = countdown(left);
  write($("cycle"), {
    solana: () => t("Next reward in {time}", { time }),
    ton: () => t("Next validation cycle in {time}", { time }),
    ethereum: () => t("Next epoch in {time}", { time }),
  }[page.chain]());
  if (Math.abs(part - drawnPart) > .002) scene?.setProgress(drawnPart = part); // any less would not show
}

// --- Tracking an address ---------------------------------------------------------------------------------

$("track").addEventListener("submit", (e) => {
  e.preventDefault();
  const field = $("address"), address = field.value.trim(), warning = $("warning");
  if (address.split(/\s+/).length > 5) {
    field.value = "";
    return write(warning, t("That looks like a secret phrase. Never paste it into a website: your public address is enough."));
  }
  const chain = recognize(address);
  if (!chain) return write(warning, t("This address doesn’t look like Solana, TON or Ethereum. Check that you copied all of it."));
  const same = (a) => (chain === "ethereum" ? a.address.toLowerCase() === address.toLowerCase() : a.address === address);
  if (addresses.some(same)) return write(warning, t("You already track this address."));
  write(warning, "");
  field.value = "";
  field.blur();
  addresses.push({ chain, address });
  remember("addresses", addresses);
  page.adding = false;
  go({ chain, view: "pearl" });
  showPearl();
  read({ chain, address });
});
$("address").addEventListener("input", () => write($("warning"), ""));

async function read({ chain, address }) {
  const before = results.get(address);
  const tracked = () => addresses.some((a) => a.address === address); // it may be removed in the meantime
  function receive(result) {
    const known = results.get(address);
    if (!tracked() || (result.loading && known?.native)) return; // a beginning never replaces a complete result
    const changed = JSON.stringify(result.native?.rewards) !== JSON.stringify(known?.native?.rewards) || !known?.positions;
    results.set(address, result);
    if (chain === page.chain) { if (changed) shapePearl(true); show(); }
    updateLabels();
  }
  try {
    receive(await readAddress(chain, address, rates, receive));
    return;
  } catch (error) {
    console.warn(error);
    results.set(address, before?.positions ? before : { error: true });
  }
  if (!tracked()) return void results.delete(address);
  if (chain === page.chain) show();
}

function readAll(onlyFailed) {
  for (const a of addresses) {
    if (onlyFailed && !results.get(a.address)?.error) continue;
    if (results.get(a.address)?.error) results.delete(a.address);
    read(a);
  }
  show();
}

function stopTracking(address) {
  addresses = addresses.filter((a) => a.address !== address);
  remember("addresses", addresses);
  forget(`rewards:${address}`);
  results.delete(address);
  shapePearl();
  show();
  updateLabels();
}

// --- The "Compare" tab --------------------------------------------------------------------------------------

function showCompare() {
  const { chain } = page;
  const rows = tokensOf(chain).filter((name) => TOKENS[name].compare).map((name) => ({ ...TOKENS[name], ...rates.tokens[name], token: name }));
  if (chain === "solana") rows.push({ platform: t("Direct staking"), token: t("median validator"), apy: rates.native.apy });
  rows.sort((a, b) => b.apy - a.apy);
  const highest = rows[0].apy;
  $("platforms").replaceChildren(...rows.map((p, i) => {
    const side = 8 + 22 * (p.apy / highest) ** 2;
    const facts = [p.token, p.total && t("{total} staked", { total: `${compact(p.total)}\u00a0${CHAINS[chain].unit}` }), p.days && t("measured over {days} d", { days: p.days })].filter(Boolean).join(" · ");
    const content = [el("i", { style: `width:${side}px;height:${side}px` }), el("p", {}, el("strong", {}, p.platform), el("span", {}, facts)), el("b", {}, percent(p.apy))];
    const row = el("li", {}, p.site ? el("a", { href: p.site, target: "_blank", rel: "noopener noreferrer" }, ...content) : el("div", {}, ...content));
    if (!reducedMotion) row.animate([{ opacity: 0, transform: "translateY(18px)" }, {}], { duration: 500, delay: i * 45, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
    return row;
  }));
  const days = Math.min(...rows.map((p) => p.days ?? 99));
  const { apy, inflation } = rates.native;
  write($("compare-note"), [
    chain === "ton" ? t("Yield worked out from the token’s price in GRAM, not from what the platform advertises.")
      : t("Yield worked out from the token’s value on the blockchain, not from what the platform advertises."),
    days < 7 && t("After one day the figure is still rough. It gets sharper every morning."),
    chain === "solana" && t("The network creates {inflation} more SOL a year, so direct staking really earns you {real}.", { inflation: percent(inflation), real: percent(realYield(apy, inflation)) }),
  ].filter(Boolean).join(" "));
}

// --- The "Over time" tab --------------------------------------------------------------------------------------

/** The slider rises gently at first: setting 2 SOL is as easy as setting 800. */
const chosenAmount = () => Number((CHAINS[page.chain].max * ($("amount").value / 100) ** 3).toPrecision(2));

function prepareTime() {
  const { value } = current();
  const slider = $("amount");
  slider.value = Math.round(Math.min(1, value / CHAINS[page.chain].max) ** (1 / 3) * 100);
  slider.exact = value; // until someone touches it, it is your real stake
}

function showTime() {
  const { chain } = page, { apy } = current();
  const years = Number($("years").value), stake = $("amount").exact ?? chosenAmount();
  const value = futureValue(stake, apy, years);
  const { unit } = CHAINS[chain];
  rollTo($("future"), value, (n) => `${plain(Number(n.toPrecision(n < 1000 ? 4 : 5)))}\u00a0${unit}`);
  $("future").classList.add("long");
  write($("future-meaning"), years ? t("including {gain} earned, or {money} at today’s price", { gain: quantity(Number((value - stake).toPrecision(4)), chain), money: roundMoney(inMoney(value - stake, chain)) })
    : t("Move the slider: one layer per year."));
  write($("years-text"), years === 0 ? t("Today") : years === 1 ? t("1 year") : t("{n} years", { n: years }));
  $("amount-text").replaceChildren(amount(quantity(stake, chain)));
  write($("time-note"), t("If the yield stays at {apy}. That’s not a promise: it changes, and so does the price.", { apy: percent(apy) }));
  for (const id of ["future", "future-meaning"]) $(id).classList.toggle("amount", Boolean(holdings(chain)));
  scene?.grow(futureValue(1, apy, years - 20) ** (1 / 3));
}
$("years").addEventListener("input", showTime);
$("amount").addEventListener("input", () => { $("amount").exact = null; showTime(); });

// --- Moving around ---------------------------------------------------------------------------------------------

function show() {
  for (const title of document.querySelectorAll(".title")) write(title, CHAINS[page.chain].name);
  if (page.view === "pearl") showPearl();
  if (page.view === "compare") showCompare();
  if (page.view === "time") { prepareTime(); showTime(); }
  tickCycle();
}

function updateLabels() {
  for (const name of NAMES) {
    labels[name].hidden = name === page.chain;
    write(labels[name].firstChild, percent((holdings(name) ?? reference(name)).apy));
  }
}

function go({ chain = page.chain, view = page.view }, updateUrl = true) {
  const otherChain = chain !== page.chain, otherView = view !== page.view;
  if (!otherChain && !otherView) return;
  Object.assign(page, { chain, view });
  if (otherChain) page.adding = false;
  if (updateUrl) history.replaceState(null, "", `#${chain}${view === "pearl" ? "" : `/${view}`}`);
  showPage();
  if (reducedMotion) return;
  // The text comes in from the side we are heading to
  const section = document.querySelector(`main > [data-view="${view}"]`);
  [...section.children].filter((e) => !e.hidden && e.id !== "platforms").forEach((e, i) => {
    e.animate([{ opacity: 0, transform: otherView ? "translateY(20px)" : "translateX(24px)" }, {}], { duration: 480, delay: i * 40, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
  });
}

function showPage() {
  Object.assign(document.body.dataset, { chain: page.chain, view: page.view });
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).getPropertyValue("--velvet");
  for (const section of document.querySelectorAll("main > section")) section.hidden = section.dataset.view !== page.view;
  for (const button of $("views").children) button.toggleAttribute("aria-current", button.dataset.view === page.view);
  scene?.choose(page.chain);
  scene?.showRing(page.view === "pearl");
  updateLabels();
  shapePearl();
  show();
}

function readUrl() {
  const [chain, view] = location.hash.slice(1).split("/");
  return { chain: NAMES.includes(chain) ? chain : page.chain, view: VIEWS.includes(view) ? view : "pearl" };
}
addEventListener("hashchange", () => go(readUrl(), false));

for (const button of $("views").children) button.addEventListener("click", () => { scrollTo({ top: 0 }); go({ view: button.dataset.view }); });
$("open-pearl").addEventListener("click", () => openPearl(!page.open));
addEventListener("keydown", (e) => {
  if (e.target.matches("input") || $("about").open || e.ctrlKey || e.altKey || e.metaKey) return;
  const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key], up = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (side) go({ chain: NAMES[(NAMES.indexOf(page.chain) + side + 3) % 3] });
  if (up && page.open && page.view === "pearl") {
    e.preventDefault();
    const count = current().rewards.length;
    scene?.show(((shownLayer ?? (up > 0 ? -1 : count)) + up + count) % count);
  }
});

// --- The small buttons --------------------------------------------------------------------------------------------

function hideAmounts(yes) {
  document.body.classList.toggle("private", yes);
  $("eye").title = $("eye").ariaLabel = yes ? t("Show amounts") : t("Hide amounts");
  remember("private", yes);
}
$("eye").addEventListener("click", () => hideAmounts(!document.body.classList.contains("private")));

$("language").textContent = language === "fr" ? "EN" : "FR";
$("language").addEventListener("click", () => {
  remember("language", language === "fr" ? "en" : "fr");
  location.reload();
});

$("open-about").addEventListener("click", () => $("about").showModal());
$("about").addEventListener("click", (e) => { if (e.target === $("about") || e.target.closest(".close")) $("about").close(); });

/** An image of the pearl, with the yield but never the amounts. */
$("share").addEventListener("click", async () => {
  const { chain } = page, { apy } = current(), name = CHAINS[chain].name;
  const image = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 });
  const c = image.getContext("2d");
  c.fillStyle = getComputedStyle(document.body).getPropertyValue("--velvet");
  c.fillRect(0, 0, 1080, 1350);
  c.strokeStyle = c.fillStyle = "#f5eee3";
  c.globalAlpha = .55;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(0, 250);
  c.quadraticCurveTo(540, 700, 1080, 250);
  c.stroke();
  c.globalAlpha = 1;
  const photo = scene.photo();
  c.save();
  c.beginPath();
  c.arc(540, 500, 372, 0, 7);
  c.clip();
  c.drawImage(photo, 540 - 380, 500 - 380, 760, 760);
  c.restore();
  const put = (text, y, size, weight) => { c.font = `${weight} ${size}px "Red Hat Display"`; c.fillText(text, 80, y); };
  put(holdings(chain) ? t("My {chain} staking", { chain: name }) : t("{chain} staking", { chain: name }), 1010, 44, 700);
  put(percent(apy), 1180, 170, 800);
  put(`${t("a year")} · Trinacre`, 1260, 40, 500);
  const file = new File([await new Promise((done) => image.toBlob(done, "image/png"))], `trinacre-${chain}.png`, { type: "image/png" });
  if (SMALL.matches && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch(() => { /* sharing cancelled */ });
    return;
  }
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  write($("share"), t("Image saved"));
  setTimeout(() => write($("share"), t("Share")), 2500);
});

// --- Here we go ------------------------------------------------------------------------------------------------------

translatePage();
hideAmounts(recall("private") ?? false);
rates = await fetch("rates.json").then((response) => response.json());
$("solana-limit").hidden = AT_HOME;
write($("privacy"), t("It is kept in this browser and sent only to the public server that reads its blockchain: {solana} for Solana, tonapi.io for TON, publicnode.com for Ethereum. Trinacre can’t sign or move anything.", { solana: AT_HOME ? "solana.com, pocket.network" : "pocket.network" }));
write($("freshness"), t("Yields and prices are measured every morning, most recently on {date}. The counter moves at the average yield: it is an estimate between two rewards.", { date: date(rates.date) }));
Object.assign(page, readUrl());
openPearl(false);
showPage();
readAll();
setInterval(tickCounter, 100);
setInterval(tickCycle, 1000);
setInterval(readAll, 3_600_000);
