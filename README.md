# PolyEngine V1

A $100 paper portfolio. Public GET requests only. No signing, wallet, exchange account, paid feed or order submission.

[Dashboard](data/) · [Actions](../../actions/workflows/paper.yml)

## Operation

After merge, GitHub Actions runs at minutes 07, 22, 37 and 52 UTC on the default branch. GitHub can delay or drop runs and suspend inactive schedules. Standard Linux runners are free for this public repository. The workflow needs write access to main for data commits. Manual dispatch on main runs the same code. The dashboard appears after the first successful scan.

Set repository Actions variable **POLY_STOP** to **1** or commit an empty **STOP** file to main to block new scans. Cancel any running job in Actions. A 15% peak equity drawdown freezes the paper account. Inspect the ledger before manually clearing the halted field. Back up data before changes. All records are public.

## Reproduce with Node 22+

- `node test.mjs` runs offline synthetic checks.
- `node scan.mjs probe` samples both catalogs and requires an international book pair. No writes.
- `node scan.mjs` writes state, compressed snapshots, dashboard and a fill log when trades occur. Run in a separate checkout for experiments.
- `node scan.mjs backtest` replays saved snapshots chronologically from $100. Output amounts are millionths of USD except ROI percent. Requires history. There is no preloaded track record. Replay uses current rules and cannot reconstruct missed books or unavailable markets.

## Coverage and assumptions

[International Gamma](https://gamma-api.polymarket.com/markets/keyset) provides discovery and resolved outcomes. [CLOB](https://clob.polymarket.com) supplies books and fee metadata. [Polymarket US](https://gateway.polymarket.us/v1/markets?limit=5&active=true&closed=false) is a separate venue. The US sample checks availability only. No US fills or cross-venue comparisons.

Discovery paginates across categories. Crypto exclusion uses keywords and metadata and may miss unusual names or exclude unrelated questions. Only tradable Yes/No pairs qualify. Each run requests held books, the top 40 by 24h volume and up to 120 rotating others. Rotation can shift with volume. Missing markets are checked for confirmed resolution. Missing quotes retain the last mark with a stale flag. Unconfirmed settlements can remain open indefinitely.

The value model estimates the Yes frequency independently of quotes with a Beta(2,2) prior per topic and question form after 30 observed resolutions. This coarse baseline has no event-specific research or proven edge. Swing extrapolates 60% of a recent move of at least three cents. Arbitrage requires both asks plus fees below $1. The two fills assume simultaneous liquidity. Directional exits target +12%, −15% or seven days when executable. Pairs wait for settlement.

Six independent $100 shadow portfolios evaluate two thresholds per strategy. Weekly selection uses only preceding observations and requires 20 fills for a candidate. The stricter default applies during warmup. Nonpositive eligible candidates can disable a strategy. Subsequent scans test the frozen choice out of sample. This is ongoing walk-forward evaluation with overlapping positions. It cannot establish profitability.

Whole shares at visible best prices only. Fees use the supplied rate × shares × price × (1 − price), rounded per leg to $0.00001, assuming cash charges and exponent one. Unsupported schedules are skipped. Entry fees enter basis. Marks use bids less estimated exit fees. Realized P&L is net proceeds less basis. ROI is net equity change divided by $100. The simulation omits latency, partial execution, rebates and queue effects.

Limits at entry are 6% per position, 30% total cost, eight concurrent positions and one per event. Maximum initial liquidation loss is 8% of cost at observed quotes. These checks cannot guarantee exit prices. Monitor repository growth as history accumulates.
