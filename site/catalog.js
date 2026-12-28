// What Trinacre can read: three blockchains, and the main staking tokens of each.
// The contract addresses come from Stakelith, which checked them on the official websites.

export const CHAINS = {
  solana: { name: "Solana", unit: "SOL", example: 100, max: 1000 },
  ton: { name: "TON", unit: "GRAM", example: 5000, max: 50000 },
  ethereum: { name: "Ethereum", unit: "ETH", example: 5, max: 50 },
};

const LIDO = "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";
const ETHERFI = "0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee";
const ONE = (10n ** 18n).toString(16).padStart(64, "0"); // "how much for 1 token?"
const LIDO_RATE = [LIDO, "0x7a28fb88" + ONE];

/**
 * compare: the token stands for its platform in the "Compare" tab.
 * pool: the Solana account that holds the token's value. rate: the Ethereum contract and its function.
 * shares: stETH and eETH are always worth 1 ETH, it is their number that grows. So we count the
 * shares, whose number doesn't move.
 */
export const TOKENS = {
  JitoSOL: { chain: "solana", compare: true, platform: "Jito", site: "https://www.jito.network/", pool: "Jito4APyf642JPZPx3hGc6WWJ8zPKtRbRs4P815Awbb" },
  JupSOL: { chain: "solana", compare: true, platform: "Jupiter", site: "https://jup.ag/", pool: "8VpRhuxa7sUUepdY3kQiTmX9rS5vx4WgaXiAnXq4KCtr" },
  mSOL: { chain: "solana", compare: true, platform: "Marinade", site: "https://marinade.finance/", mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So" },
  PSOL: { chain: "solana", compare: true, platform: "Phantom", site: "https://phantom.com/", pool: "pSPcvR8GmG9aKDUbn9nbKYjkxt9hxMS7kF1qqKJaPqJ" },

  tsTON: { chain: "ton", compare: true, platform: "Tonstakers", site: "https://tonstakers.com/", contract: "EQC98_qAmNEptUtPc7W6xdHh_ZHrBUFpw5Ft_IzNU20QAJav" },
  stGRAM: { chain: "ton", compare: true, platform: "bemo", site: "https://bemo.fi/", contract: "EQDNhy-nxYFgUqzfUzImBEP67JqsyMIcyk2S5_RwNNEYku0k" },

  stETH: { chain: "ethereum", compare: true, platform: "Lido", site: "https://www.lido.fi", contract: LIDO, shares: "0xf5eb42dc", rate: LIDO_RATE },
  wstETH: { chain: "ethereum", platform: "Lido", contract: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", rate: LIDO_RATE },
  weETH: { chain: "ethereum", compare: true, platform: "ether.fi", site: "https://www.ether.fi/", contract: ETHERFI, rate: [ETHERFI, "0x679aefce"] },
  eETH: { chain: "ethereum", platform: "ether.fi", contract: "0x35fA164735182de50811E8e2E824cFb9B6118ac2", shares: "0xce7c2ac2", rate: [ETHERFI, "0x679aefce"] },
  cbETH: { chain: "ethereum", compare: true, platform: "Coinbase", site: "https://www.coinbase.com/cbeth", contract: "0xBe9895146f7AF43049ca1c1AE358B0541Ea49704", rate: ["0xBe9895146f7AF43049ca1c1AE358B0541Ea49704", "0x3ba0b9a9"] },
  rETH: { chain: "ethereum", compare: true, platform: "Rocket Pool", site: "https://rocketpool.net/", contract: "0xae78736Cd615f374D3085123A210448E74Fc6393", rate: ["0xae78736Cd615f374D3085123A210448E74Fc6393", "0xe6aa216c"] },
};

export const tokensOf = (chain) => Object.keys(TOKENS).filter((name) => TOKENS[name].chain === chain);

const FORMATS = [
  ["ethereum", /^0x[0-9a-fA-F]{40}$/],
  ["ton", /^([A-Za-z0-9_-]{48}|-?[01]:[0-9a-fA-F]{64})$/],
  ["solana", /^[1-9A-HJ-NP-Za-km-z]{32,44}$/],
];

/** Tells which blockchain an address belongs to from its shape, or returns undefined. */
export const recognize = (address) => FORMATS.find(([, format]) => format.test(address))?.[0];
