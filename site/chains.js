// Reads the three blockchains. The same file serves the browser and measure.js.
import { DAY } from "./math.js";
import { TOKENS, tokensOf } from "./catalog.js";
import { recall, remember } from "./storage.js";

const IN_BROWSER = typeof document !== "undefined";
const AT_HOME = IN_BROWSER && ["127.0.0.1", "localhost"].includes(location.hostname);

// Solana's official server refuses requests coming from a web page: on your computer, main.py
// passes them on. The published site goes through Pocket, a network of volunteer servers: they do
// answer web pages, but you often have to ask again, and they soon forget the past.
const POCKET = "https://solana.api.pocket.network";
const VIA_POCKET = IN_BROWSER && !AT_HOME;
const SOLANA = AT_HOME ? "/solana" : IN_BROWSER ? POCKET : "https://api.mainnet-beta.solana.com";
const POCKET_ATTEMPTS = 9;
const FRESH_EPOCHS = 11; // beyond that, almost every Pocket server has forgotten
const TON = "https://tonapi.io/v2";
const ETHEREUM = "https://ethereum-rpc.publicnode.com";
const ETHEREUM_PAST = "https://eth.api.pocket.network"; // keeps the whole history, 60 questions a minute

const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
const LAMPORTS = 1e9;
const ACCOUNTS_PER_QUESTION = 32; // Solana's server refuses to read more at once

export class NetworkError extends Error {}
const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));
const hostOf = (url) => url.split("/")[2] ?? "Solana";

/** Returns the JSON answer, or null if the server doesn't know what we ask for. Waits when it slows us down. */
export async function request(url, body, attempts = 5) {
  const options = body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  let reason;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(60_000) });
      if (response.ok) return await response.json();
      if (response.status === 404) return null;
      reason = `error ${response.status}`;
      if (response.status < 500 && response.status !== 429) break;
    } catch (error) {
      reason = error.name;
    }
    if (attempt < attempts) await wait(1.5 * attempt);
  }
  throw new NetworkError(`${hostOf(url)}: ${reason}`);
}

/** Asks several questions in a single request. A refused question gives undefined. */
async function ask(url, questions) {
  const batch = questions.map(([method, params = []], id) => ({ jsonrpc: "2.0", id, method, params }));
  const answers = await request(url, batch, AT_HOME ? 3 : 5);
  if (!Array.isArray(answers)) throw new NetworkError(`${hostOf(url)}: request refused`);
  const byId = new Map(answers.map((a) => [a.id, a.result]));
  return batch.map(({ id }) => byId.get(id));
}

/** The same, when every single answer is needed. */
async function askAll(url, questions) {
  const answers = await ask(url, questions);
  if (answers.includes(undefined)) throw new NetworkError(`${hostOf(url)}: incomplete answer`);
  return answers;
}

// --- Solana ------------------------------------------------------------------------------

/** Asks Solana some questions. A question left without an answer gives undefined. */
async function askSolana(questions) {
  if (!VIA_POCKET) {
    try {
      return await ask(SOLANA, questions);
    } catch (error) {
      if (!AT_HOME) throw error; // otherwise the official server is slowing us down: go through Pocket
    }
  }
  return Promise.all(questions.map(insist));
}

/** Pocket hands each attempt to a different server: by insisting, we end up on one that knows. */
async function insist([method, params = []]) {
  for (let attempt = 0; attempt < POCKET_ATTEMPTS; attempt++) {
    const answer = await inTurn(() => request(POCKET, { jsonrpc: "2.0", id: 1, method, params }, 1).catch(() => null));
    if (answer?.result !== undefined) return answer.result;
    // A server that doesn't know: quickly try another. Pocket slowing us down: wait longer and longer
    await wait(answer ? .3 : .5 * (attempt + 1));
  }
}

// Too many requests at once, and Pocket starts refusing them
let free = 6;
const queue = [];
async function inTurn(action) {
  if (free) free--;
  else await new Promise((enter) => queue.push(enter));
  try {
    return await action();
  } finally {
    if (queue.length) queue.shift()(); // the place goes straight to the next one
    else free++;
  }
}

export async function solana(questions) {
  const answers = await askSolana(questions);
  if (answers.includes(undefined)) throw new NetworkError("Solana: incomplete answer");
  return answers;
}

/** The active stake accounts of a wallet, or the stake account itself. */
async function stakeAccounts(address, epoch) {
  // A stake account is a run of bytes: the owner's address starts at byte 44
  const filters = [{ memcmp: { offset: 44, bytes: address } }];
  const [found, { value: [itself] }] = await solana([
    ["getProgramAccounts", [STAKE_PROGRAM, { encoding: "jsonParsed", filters }]],
    ["getMultipleAccounts", [[address], { encoding: "jsonParsed" }]],
  ]);
  const accounts = found.map((a) => [a.pubkey, a.account]);
  if (itself?.owner === STAKE_PROGRAM) accounts.push([address, itself]);
  return accounts.flatMap(([account, { data }]) => {
    const delegation = data.parsed?.info?.stake?.delegation;
    // An account that is still staking holds the largest possible integer as its end epoch
    return delegation && Number(delegation.deactivationEpoch) >= epoch
      ? [{ account, stake: Number(delegation.stake) / LAMPORTS }] : [];
  });
}

async function readSolana(address, rates, onStep) {
  const [{ epoch }] = await solana([["getEpochInfo"]]);
  const tokens = tokensOf("solana").filter((name) => rates.tokens[name]);
  const [accounts, balances] = await Promise.all([
    stakeAccounts(address, epoch),
    solana(tokens.map((name) => ["getTokenAccountsByOwner", [address, { mint: rates.tokens[name].mint }, { encoding: "jsonParsed" }]])),
  ]);
  const positions = tokens.map((name, i) => ({
    name, quantity: balances[i].value.reduce((sum, a) => sum + Number(a.account.data.parsed.info.tokenAmount.uiAmountString), 0),
  }));
  if (!accounts.length) return { positions, native: null };

  const { start, length, number } = rates.cycles.solana;
  const known = recall(`rewards:${address}`) ?? {}; // a past reward never changes: no need to ask for it twice
  const batches = [];
  for (let i = 0; i < accounts.length; i += ACCOUNTS_PER_QUESTION) {
    batches.push(accounts.slice(i, i + ACCOUNTS_PER_QUESTION).map((a) => a.account));
  }

  async function fillIn(epochs) {
    const missing = epochs.filter((e) => known[e] === undefined);
    if (!missing.length) return;
    const requests = missing.flatMap((e) => batches.map((batch) => [e, batch]));
    const answers = await askSolana(requests.map(([e, batch]) => ["getInflationReward", [batch, { epoch: e }]]));
    for (const e of missing) {
      const read = answers.filter((_, i) => requests[i][0] === e);
      if (read.includes(undefined)) continue; // it will have to wait for the next visit
      const received = read.flat().filter((r) => r?.amount);
      const amount = received.reduce((sum, r) => sum + r.amount, 0) / LAMPORTS;
      const before = received.reduce((sum, r) => sum + r.postBalance - r.amount, 0) / LAMPORTS;
      if (amount || e < epoch - 1) known[e] = [amount, before]; // the last one may still be on its way
    }
    remember(`rewards:${address}`, known);
  }
  const summary = (loading) => ({
    positions, loading,
    native: {
      value: accounts.reduce((sum, a) => sum + a.stake, 0),
      // An epoch is paid at the start of the next one
      rewards: withoutGap(known, epoch - 1).filter((e) => known[e][0]).map((e) => {
        const [amount, before] = known[e];
        return { date: Math.round(start + (e + 1 - number) * length), amount, rate: amount / before };
      }),
    },
  });

  // The stake shows right away, the rewards come next
  const epochs = Array.from({ length: 30 }, (_, i) => epoch - 1 - i);
  onStep(summary(true));
  await fillIn(VIA_POCKET ? epochs.slice(0, FRESH_EPOCHS) : epochs);
  return summary(false);
}

/** The last 30 epochs we could read, stopping at the first one missing: a total with a gap would be wrong. */
export function withoutGap(known, last) {
  const from = known[last] ? last : last - 1; // the last one may not have been paid yet
  const list = [];
  for (let e = from; known[e] && list.length < 30; e--) list.unshift(e);
  return list;
}

// --- TON -----------------------------------------------------------------------------------

export const ton = (path) => request(TON + path);

async function readTon(address) {
  const positions = [];
  for (const name of tokensOf("ton")) { // one after the other: the free server soon slows us down
    const balance = await ton(`/accounts/${encodeURIComponent(address)}/jettons/${TOKENS[name].contract}`);
    positions.push({ name, quantity: Number(balance?.balance ?? 0) / 1e9 });
  }
  return { positions, native: null };
}

// --- Ethereum ------------------------------------------------------------------------------

// Multicall is a public contract: we hand it a list of questions, it asks them all and gives the
// answers back together. So eight tokens cost the server a single question.
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
const DATE = [MULTICALL, "0x0f28c97d"]; // getCurrentBlockTimestamp()
const TOTAL = "0x18160ddd"; // totalSupply()
const BALANCE = "0x70a08231"; // balanceOf(address)
const word = (n) => n.toString(16).padStart(64, "0"); // a contract reads and answers in words of 32 bytes

/** Writes [[contract, data], ...] the way Multicall expects it. */
export function encodeCalls(calls) {
  const entries = calls.map(([contract, data]) => {
    const bytes = data.slice(2);
    // contract, "carry on even if this question fails", distance to the data, its length
    return contract.slice(2).toLowerCase().padStart(64, "0") + word(1) + word(96) + word(bytes.length / 2)
      + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, "0");
  });
  let position = 32 * entries.length;
  const distances = entries.map((e) => { const here = word(position); position += e.length / 2; return here; });
  return "0x82ad56cb" + word(32) + word(entries.length) + distances.join("") + entries.join("");
}

/** Reads Multicall's answer: one number per question, or null for those that failed. */
export function decodeResults(text) {
  const words = text.slice(2).match(/.{64}/g).map((w) => BigInt("0x" + w));
  return words.slice(2, 2 + Number(words[1])).map((distance) => {
    const start = 2 + Number(distance) / 32;
    return words[start] && words[start + 2] >= 32n ? Number(words[start + 3]) : null;
  });
}

async function readContracts(calls, blocks = ["latest"], server = ETHEREUM) {
  const call = { to: MULTICALL, data: encodeCalls(calls) };
  const results = await askAll(server, blocks.map((block) => ["eth_call", [call, block]]));
  return results.map(decodeResults);
}

async function readEthereum(address) {
  const names = tokensOf("ethereum");
  const [balances] = await readContracts(names.map((name) =>
    [TOKENS[name].contract, (TOKENS[name].shares ?? BALANCE) + address.slice(2).toLowerCase().padStart(64, "0")]));
  if (balances.includes(null)) throw new NetworkError("Ethereum: incomplete answer");
  return { positions: names.map((name, i) => ({ name, quantity: balances[i] / 1e18 })), native: null };
}

/** { token: { total, rates: [[date, rate], ...] } }, one point a day over the last 30 days. */
export async function measureEthereum() {
  const names = tokensOf("ethereum");
  const [latest] = await askAll(ETHEREUM, [["eth_blockNumber"]]);
  const blocks = Array.from({ length: 30 }, (_, i) => "0x" + (Number(latest) - (30 - i) * (DAY / 12)).toString(16));
  const calls = [DATE, ...names.map((name) => TOKENS[name].rate)];
  const days = [...await readContracts(calls, blocks, ETHEREUM_PAST), ...await readContracts(calls)];
  const [totals] = await readContracts(names.map((name) => [TOKENS[name].contract, TOTAL]));
  return Object.fromEntries(names.map((name, i) => {
    const rates = days.filter((day) => day[i + 1]).map((day) => [day[0], day[i + 1] / 1e18]);
    return [name, { total: (totals[i] / 1e18) * (TOKENS[name].shares ? 1 : rates.at(-1)[1]), rates }];
  }));
}

/**
 * What an address has staked: { positions: [{ name, quantity }], native: { value, rewards } or null }.
 * onStep receives the same result, still incomplete, while a long read goes on.
 */
export function readAddress(chain, address, rates, onStep) {
  return { solana: readSolana, ton: readTon, ethereum: readEthereum }[chain](address, rates, onStep);
}
