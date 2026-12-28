// Measures what each staking token earns and writes it to site/rates.json.
// GitHub runs it every morning. On your computer: node measure.js
//
// A source that is down keeps the figures of the day before.
import { readFile, writeFile } from "node:fs/promises";
import { DAY, YEAR, compound, measuredApy, median } from "./site/math.js";
import { TOKENS, tokensOf } from "./site/catalog.js";
import { measureEthereum, request, solana, ton } from "./site/chains.js";

const FILE = new URL("site/rates.json", import.meta.url);
const ONLINE = process.env.SITE; // the address of the published site: its figures are the freshest
const COINGECKO = "https://api.coingecko.com/api/v3/simple/price?ids=solana,the-open-network,ethereum&vs_currencies=eur,usd";
const SMALLEST_STAKE = 100_000e9; // in lamports: any smaller, and a validator depends too much on luck
const now = Math.floor(Date.now() / 1000);

async function latestRates() {
  const local = JSON.parse(await readFile(FILE, "utf8").catch(() => '{"prices":{},"cycles":{},"native":{},"tokens":{}}'));
  const published = ONLINE && await request(`${ONLINE}rates.json`, null, 2).catch(() => null);
  return published?.date > (local.date ?? 0) ? published : local;
}

async function readPrices(rates) {
  const prices = await request(COINGECKO);
  rates.prices = { solana: prices.solana, ton: prices["the-open-network"], ethereum: prices.ethereum };
}

async function readSolana(rates) {
  const names = tokensOf("solana").filter((name) => TOKENS[name].pool);
  const [info, samples, inflation, votes, accounts] = await solana([
    ["getEpochInfo"], ["getRecentPerformanceSamples", [60]], ["getInflationRate"], ["getVoteAccounts"],
    ["getMultipleAccounts", [names.map((name) => TOKENS[name].pool), { encoding: "base64" }]],
  ]);
  const sum = (key) => samples.reduce((total, sample) => total + sample[key], 0);
  const length = (info.slotsInEpoch * sum("samplePeriodSecs")) / sum("numSlots");
  const start = Math.round(now - (info.slotIndex / info.slotsInEpoch) * length);
  rates.cycles.solana = { start, length, number: info.epoch };

  // Since Alpenglow (October 2026), vote credits are the lamports earned for those who delegate:
  // credits / stake gives the rate of the epoch, before commission.
  const earned = votes.current.filter((v) => v.activatedStake >= SMALLEST_STAKE).flatMap((v) => {
    const past = v.epochCredits.find(([epoch]) => epoch === info.epoch - 1);
    const commission = v.inflationRewardsCommissionBps != null ? v.inflationRewardsCommissionBps / 1e4 : v.commission / 100;
    return past && commission < 1 ? [((past[1] - past[2]) / v.activatedStake) * (1 - commission)] : [];
  });
  rates.native = { apy: compound(median(earned), YEAR / length), inflation: inflation.total, validators: earned.length };

  names.forEach((name, i) => {
    const pool = readPool(Buffer.from(accounts.value[i].data[0], "base64"));
    const points = [[start, pool.rate]];
    if (pool.previous) points.unshift([Math.round(start - length), pool.previous]);
    rates.tokens[name] = { mint: pool.mint, total: pool.total, rates: addPoints(rates.tokens[name]?.rates, points, length / 2) };
  });
}

/** A "stake pool" account is a run of bytes. An optional field starts with 0 when it is empty. */
export function readPool(bytes) {
  let position = 258;
  const integer = () => Number(bytes.readBigUInt64LE((position += 8) - 8));
  const optional = (size) => { position += 1 + (bytes[position] ? size : 0); };
  const [total, tokens] = [integer(), integer()];
  position += 8 + 48 + 16; // epoch, lockup, fees
  optional(16);
  optional(32);
  optional(32);
  position += 32;
  optional(16);
  position += 1;
  optional(32);
  position += 17;
  optional(32);
  position += 16;
  optional(16);
  const [tokensBefore, totalBefore] = [integer(), integer()];
  return { mint: base58(bytes.subarray(162, 194)), total: total / 1e9, rate: total / tokens, previous: tokensBefore ? totalBefore / tokensBefore : null };
}

function base58(bytes) {
  const digits = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let number = BigInt("0x" + bytes.toString("hex")), text = "";
  for (; number; number /= 58n) text = digits[Number(number % 58n)] + text;
  return "1".repeat(bytes.findIndex((b) => b)) + text;
}

/** Adds points to a 31-day history, except those it already has, give or take `margin` seconds. */
export function addPoints(old = [], fresh, margin) {
  const missing = fresh.filter(([date]) => old.every(([known]) => Math.abs(known - date) > margin));
  return [...old, ...missing].filter(([date]) => date > now - 31 * DAY).sort((a, b) => a[0] - b[0]);
}

async function readMarinade(rates) {
  // Marinade's contract has a format of its own: we go through their service
  const answer = await request("https://api.marinade.finance/msol/apy/30d");
  const seconds = (date) => Math.floor(new Date(date) / 1000);
  const { mint } = TOKENS.mSOL;
  const [supply] = await solana([["getTokenSupply", [mint]]]);
  const points = [[seconds(answer.start_time), answer.start_price], [seconds(answer.end_time), answer.end_price]];
  rates.tokens.mSOL = { mint, total: Number(supply.value.uiAmountString) * answer.end_price, rates: addPoints(rates.tokens.mSOL?.rates, points, DAY / 2) };
}

async function readTon(rates) {
  const settings = await ton("/blockchain/config");
  const { utime_since: start, utime_until: end } = settings["34"].validators ?? settings["34"];
  rates.cycles.ton = { start, length: end - start };
  for (const name of tokensOf("ton")) {
    const { contract } = TOKENS[name];
    const { points } = await ton(`/rates/chart?token=${contract}&currency=ton&start_date=${now - 30 * DAY}&end_date=${now}&points_count=31`);
    const history = points.sort((a, b) => a[0] - b[0]);
    const { total_supply: supply } = await ton(`/jettons/${contract}`);
    rates.tokens[name] = { total: (Number(supply) / 1e9) * history.at(-1)[1], rates: history };
  }
}

async function readEthereum(rates) {
  rates.cycles.ethereum = { start: 1606824023, length: 384 }; // 32 blocks of 12 seconds, since the very first day
  Object.assign(rates.tokens, await measureEthereum());
}

async function measure() {
  const rates = await latestRates();
  const failures = [];
  await Promise.all([readPrices, readSolana, readMarinade, readTon, readEthereum].map((source) =>
    source(rates).catch((error) => failures.push(`${source.name}: ${error.message}`))));
  for (const token of Object.values(rates.tokens)) {
    token.apy = measuredApy(token.rates);
    token.days = Math.round((token.rates.at(-1)[0] - token.rates[0][0]) / DAY);
  }
  const complete = rates.native.apy && rates.prices.solana && Object.keys(TOKENS).every((name) => rates.tokens[name]);
  if (failures.length) console.warn("Down:", failures.join("; "));
  if (!complete) throw new Error("Some figures are missing: the file was left as it was.");
  if (!failures.length || !rates.date) rates.date = now;
  await writeFile(FILE, JSON.stringify(rates, (_, v) => (typeof v === "number" ? Number(v.toPrecision(10)) : v)));
  console.log(`SOL ${(rates.native.apy * 100).toFixed(2)}%`, ...Object.entries(rates.tokens).map(([name, token]) => `· ${name} ${(token.apy * 100).toFixed(2)}%`));
}

if (process.argv[1]?.endsWith("measure.js")) await measure();
