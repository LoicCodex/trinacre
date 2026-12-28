# Trinacre

Your **SOL**, **TON** and **ETH** staking, layer by layer.

A pearl grows layer by layer. So does staking: every reward is added to your stake, then earns in turn. Trinacre reads your rewards on the blockchain and turns them into a pearl.

**[Open Trinacre](https://loiccodex.github.io/trinacre/)**: nothing to install, no account, no keys.

[![The Solana pearl, cut open](docs/pearl.jpg)](https://loiccodex.github.io/trinacre/)

## What it does

- **Track an address**: paste it, and Trinacre works out which blockchain it belongs to. You see what you earned, a counter that keeps moving, your stake and your measured yield.
- **Open the pearl**: the cut shows one layer per reward, with its date and amount.
- **See what comes next**: the ring around the pearl fills up until the next cycle.
- **Compare** the main platforms of each crypto on what they really pay.
- **Look ahead**: up to 20 years, one layer per year.
- **Share** a picture of your pearl, with your yield but never your amounts.
- Hide your amounts in one click. In English (dollars) or in French (euros).

With the keyboard: ← and → switch pearls, ↑ and ↓ go through the layers of an open pearl.

## What it reads

| Blockchain | Staking |
|---|---|
| Solana | SOL delegated to a validator, JitoSOL, JupSOL, mSOL, PSOL |
| TON | tsTON, stGRAM |
| Ethereum | stETH, wstETH, eETH, weETH, cbETH, rETH |

## Run it on your computer

Mostly useful for Solana: you get the last 30 rewards right away. You need [Python](https://www.python.org/downloads/) 3.11 or newer, and no library.

```powershell
git clone https://github.com/LoicCodex/trinacre
cd trinacre
python main.py
```

The site opens at http://127.0.0.1:8100 and runs as long as the window stays open.

## Privacy

- Trinacre **never** asks for a secret phrase or a private key, and can't sign anything.
- Your address stays in your browser. It is only sent to the public server that reads its blockchain: `solana.com` or `pocket.network`, `tonapi.io`, `publicnode.com`.
- No cookies, no visitor statistics, no file loaded from another website.

## The code

| File | Role |
|---|---|
| `site/app.js` | the page and its three tabs |
| `site/scene.js` | the pearls and their thread, drawn by the graphics card (WebGL2) |
| `site/chains.js` | reads Solana, TON and Ethereum |
| `site/math.js` | the maths, without any network call |
| `site/catalog.js` | the blockchains and tokens it knows |
| `site/language.js` | the French version of every sentence |
| `site/storage.js` | what the browser remembers |
| `measure.js` | measures yields and prices, every morning on GitHub |
| `main.py` | opens the site on your computer and passes its questions on to Solana |

No library, neither for the site nor for the programs. To run the tests: `npm test` and `python -m unittest discover tests`.

## Limits

- On the published site, the Solana servers open to web pages soon forget the past. You see about 10 rewards, and new ones are added with each visit.
- For a token such as tsTON or stETH, past rewards are worked out with the quantity you hold today.
- Past rewards are converted at the current price, not at the price of the day.
- Future yields are estimates. Nothing here is investment advice.

## License

[MIT](LICENSE). The Red Hat Display typeface is under the SIL OFL license. Trinacre is the little brother of [Stakelith](https://github.com/LoicCodex/stakelith) and is not affiliated with any of the platforms it mentions.
