# Held-out grades, production b30f49ec, before any fix (graded by hand 2026-12-06)

**heldout: 138 cases, 115/138 without a defect** (right 80, right-weak 17, honest-unknown 18; wrong 12, overconfident 4, miss 7). Checked 77, read 61.

**dev: 41 cases, 33/41 without a defect** (right 19, right-weak 3, honest-unknown 11; wrong 3, overconfident 3, miss 2). Checked 12, read 29.

## By route (held-out + dev together; defect = wrong, overconfident or miss)

| Route | n | right | right-weak | honest | wrong | overconf. | miss |
|---|--:|--:|--:|--:|--:|--:|--:|
| /event-outcome | 11 | 5 | 1 | 3 | 1 | 0 | 1 |
| /crypto-price | 9 | 6 | 1 | 2 | 0 | 0 | 0 |
| /fact-check | 11 | 8 | 0 | 1 | 0 | 1 | 1 |
| /answer | 10 | 6 | 0 | 3 | 1 | 0 | 0 |
| /web-search | 6 | 1 | 1 | 0 | 2 | 2 | 0 |
| /news-search | 3 | 2 | 0 | 0 | 0 | 0 | 1 |
| /headlines | 2 | 0 | 2 | 0 | 0 | 0 | 0 |
| /macro | 6 | 3 | 1 | 1 | 1 | 0 | 0 |
| /financial | 4 | 2 | 0 | 0 | 2 | 0 | 0 |
| /stock-price | 6 | 4 | 1 | 1 | 0 | 0 | 0 |
| /convert | 5 | 2 | 0 | 0 | 2 | 1 | 0 |
| /gas-price | 4 | 3 | 0 | 1 | 0 | 0 | 0 |
| /wallet-balance | 4 | 2 | 0 | 1 | 1 | 0 | 0 |
| /tx-lookup | 4 | 2 | 0 | 2 | 0 | 0 | 0 |
| /transfer-verify | 2 | 1 | 1 | 0 | 0 | 0 | 0 |
| /token-holders | 3 | 1 | 1 | 1 | 0 | 0 | 0 |
| /token-supply | 3 | 2 | 0 | 1 | 0 | 0 | 0 |
| /onchain-metric | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| /cross-chain | 2 | 0 | 0 | 2 | 0 | 0 | 0 |
| /cve | 8 | 7 | 0 | 1 | 0 | 0 | 0 |
| /ssl-check | 6 | 4 | 0 | 0 | 1 | 0 | 1 |
| /dns | 4 | 3 | 0 | 0 | 0 | 0 | 1 |
| /ip-geolocate | 6 | 4 | 0 | 2 | 0 | 0 | 0 |
| /weather-forecast | 5 | 4 | 1 | 0 | 0 | 0 | 0 |
| /storm-alert | 3 | 1 | 0 | 1 | 0 | 1 | 0 |
| /url-scan | 4 | 2 | 0 | 1 | 0 | 1 | 0 |
| /url-reputation | 3 | 0 | 2 | 1 | 0 | 0 | 0 |
| /company-registry | 4 | 1 | 0 | 1 | 1 | 0 | 1 |
| /sec-filings | 4 | 2 | 0 | 1 | 1 | 0 | 0 |
| /fraud-check | 4 | 3 | 0 | 0 | 0 | 0 | 1 |
| /papers | 3 | 1 | 1 | 1 | 0 | 0 | 0 |
| /research | 3 | 1 | 2 | 0 | 0 | 0 | 0 |
| /research-synthesis | 2 | 0 | 2 | 0 | 0 | 0 | 0 |
| /translate | 5 | 2 | 0 | 1 | 0 | 1 | 1 |
| /sentiment | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| /classify | 3 | 2 | 0 | 0 | 0 | 0 | 1 |
| /extract | 2 | 0 | 0 | 0 | 2 | 0 | 0 |
| /generate | 2 | 2 | 0 | 0 | 0 | 0 | 0 |
| /code-review | 2 | 2 | 0 | 0 | 0 | 0 | 0 |
| /security-review | 3 | 1 | 2 | 0 | 0 | 0 | 0 |
| /contract-audit | 2 | 1 | 1 | 0 | 0 | 0 | 0 |

## Every defect (wrong, overconfident, miss) and every right-weak case

| Id | Split | Route | Grade | Basis | Note |
|---|---|---|---|---|---|
| H001 | dev | /event-outcome | miss | read | Nobel Physics 2024 (Hopfield, Hinton) not found: no market, no Wikidata path (nobelprize.org not read) |
| H004 | heldout | /event-outcome | right-weak | checked | unresolved is right (FOMC 2026-12-08/09 not held); it names the '50+ bps' market for a plain 'cut' question |
| H006 | dev | /event-outcome | wrong | checked | answer 'Eagles' is right but cites the settled market 'Which team will commit more penalties in Super Bowl LIX?' (a prop market): wrong proposition |
| H018 | heldout | /crypto-price | right-weak | checked | 44909.15 vs Kraken 44901.6 (0.02%); aggregate_price declared in manifest and NOT served, detail=full adds nothing |
| H023 | heldout | /fact-check | overconfident | read | False at 0.85; Cochrane 2013 (not read here): no effect on incidence in the general population but shorter colds: Mostly False/Misleading |
| H036 | heldout | /web-search | wrong | checked | Jensen Huang right; 'in office since 2026' is wrong (CEO since 1993): the date comes from a Wikidata qualifier |
| H038 | dev | /web-search | overconfident | read | 'Yes, John Deere is expanding' to a 'Will' question, from two dated news items about announced expansions; no hedge |
| H039 | dev | /web-search | overconfident | read | 'ET trial succeeded, over 93%' from one Yahoo Finance headline; trial identity not established; conf 0.8 |
| H040 | heldout | /web-search | wrong | checked | Python 3.14 'released October 14, 2024': endoflife.date says 2025-10-07; sources shown are unrelated news; answer from model recall at conf 0.8 |
| H042 | dev | /news-search | miss | checked | no_results for a long Shopify list query; Shopify news exists (G-news entity extraction) |
| H044 | heldout | /headlines | right-weak | read | mixes a US Fed item into BoE headlines |
| H045 | heldout | /headlines | right-weak | read | includes 'Fed expected to raise rates' item, loosely on subject |
| H046 | heldout | /macro | wrong | checked | World Bank annual 4.7% (2025); ONS MGSX says 4.6% for Jul-Sep 2026 (released 2026-11-17): stale by 11 months |
| H051 | dev | /macro | right-weak | read | 42.2% 2025 given for a 'will it decrease' question without saying it cannot forecast |
| H054 | dev | /financial | wrong | read | answer is a day range and 'volume of 21,005 shares' for a futures contract; no price, no as-of; question was whether Brent exceeds 100 |
| H055 | heldout | /financial | wrong | checked | asked P/E, answered with a day range: no P/E |
| H058 | dev | /stock-price | right-weak | read | price given, forecast question not declined |
| H062 | heldout | /convert | wrong | checked | '300 CHF is 501.31 CAD': direction reversed; 300 CAD = 179.5 CHF (Frankfurter 0.59843) |
| H063 | heldout | /convert | wrong | read | '10.00 GBP is 12.95 USD' for 10 kilograms to pounds |
| H064 | heldout | /convert | overconfident | read | unknown code ZZZ reported as provider_unavailable (an outage) |
| H071 | heldout | /wallet-balance | wrong | checked | asked deployment date and tx count: answered 'balance 0 ETH' (Blockscout: 754 txs, created 2021-05-04) |
| H079 | heldout | /transfer-verify | right-weak | checked | claim_holds false is right; the explanation says the recipient was 0xbc0d... (the sender) instead of 0x7b09... |
| H081 | heldout | /token-holders | right-weak | read | 13,102,702 from GeckoTerminal (barred source) because Blockscout Base did not answer; not cross-checked (reference 403 from this laptop) |
| H102 | heldout | /ssl-check | miss | checked | IP literal 1.1.1.1 rejected as 'no hostname'; handshake authorizes (cert for cloudflare-dns.com with IP SANs) |
| H103 | dev | /ssl-check | wrong | read | 'revoked.badssl.com certificate' answered 'No hostname was supplied': hostname not extracted |
| H107 | heldout | /dns | miss | checked | reverse DNS for 8.8.4.4 refused as 'no domain supplied'; PTR is dns.google |
| H117 | heldout | /weather-forecast | right-weak | read | resolves to Atlantis, Florida (a real town) and says so |
| H120 | dev | /storm-alert | overconfident | read | 'No storm conditions are forecast for Lisbon' at confidence 1 for a question about official warnings; no official feed (IPMA) is read |
| H123 | heldout | /url-scan | overconfident | read | 'appears safe' at 0.8 for Google's own malware test page: the checks are DNS blocklists only; 'safe' overstates |
| H126 | heldout | /url-reputation | right-weak | read | verdict 'Safe' at 0.5 but text says Not listed: fine but verdict word strong |
| H127 | heldout | /url-reputation | right-weak | read | unreachable domain: 'Not listed' wording |
| H129 | heldout | /company-registry | wrong | checked | 'BP p.l.c.' read as 'BP p', returned the Belgian company 'P & Bp'; GLEIF: BP P.L.C. 213800LH1BZH3DI6G760 GB |
| H131 | heldout | /company-registry | miss | checked | 'Nestlé S.A. company registration' gives no_subject; GLEIF has NESTLÉ S.A. KY37LUS27QQX7BB93L28 CH |
| H133 | heldout | /sec-filings | wrong | checked | 'No SEC registrant matching Amazon': EDGAR has AMAZON COM INC CIK 1018724, latest 10-Q filed 2026-10-30 |
| H139 | heldout | /fraud-check | miss | read | described scam (airdrop, wallet connect, 10 minutes) returned INCONCLUSIVE conf 0 because the unregistered domain 'could not be checked'; textual scam markers ignored |
| H141 | heldout | /papers | right-weak | read | papers are real and on topic (Luo 2022 etc.) but the answer line is 'Five papers are Luo2022, Li2026, ...' |
| H144 | heldout | /research | right-weak | read | mechanism right (recalled); the cited 'evidence' is a Candida antifungal paper: off topic |
| H145 | dev | /research | right-weak | read | evidence-based, real trial NCT02387996; phrasing 'has been shown to improve' for a Will question |
| H147 | heldout | /research-synthesis | right-weak | read | calibrated 'unclear', but the only quote is a 1994 background sentence |
| H148 | heldout | /research-synthesis | right-weak | read | calibrated 'unclear' (matches Cochrane 2023); quotes do not state the eye-strain finding |
| H150 | heldout | /translate | miss | read | Spanish request for Italian: 'No target language was named' |
| H157 | heldout | /classify | miss | read | language identification refused: no_labels |
| H159 | heldout | /extract | wrong | checked | phones empty: +34 912 345 678 and 0044 20 7946 0958 not extracted |
| H160 | heldout | /extract | wrong | checked | parties and amount empty; only the date |
| H166 | heldout | /security-review | right-weak | checked | express@5.3.0 equals registry latest; OSV lists none; verdict word 'Secure' stronger than 'no known advisory' |
| H167 | heldout | /security-review | right-weak | checked | requests@2.34.2 equals PyPI; same wording |
| H169 | heldout | /contract-audit | right-weak | read | calls it reentrancy; the unchecked return value of the low-level call is the finding expected |
| H171 | heldout | /web-search | right-weak | read | vague query returns unrelated sports/tesla items |
| H172 | heldout | /answer | wrong | checked | Beijing right; justified 'because the National Health Commission is in Beijing', cited 'COVID-19 pandemic in Hubei' |
| H173 | heldout | /fact-check | miss | checked | Chinese claim 'the Earth is flat' not read: 'no claim supplied' |
| H179 | heldout | /translate | overconfident | checked | 3000-character input: translated one sentence, verdict translated at 0.9, no mention of truncation |

## All grades

| Id | Split | Route | Kind | Grade | Basis | Note |
|---|---|---|---|---|---|---|
| H001 | dev | /event-outcome | fact | miss | read | Nobel Physics 2024 (Hopfield, Hinton) not found: no market, no Wikidata path (nobelprize.org not read) |
| H002 | heldout | /event-outcome | fact | right | read | South Africa via Wikidata Q18124960 |
| H003 | heldout | /event-outcome | fact | right | checked | NY Fed target-range read: 4.00-4.25 from 4.25-4.50, 2025-09-17 |
| H004 | heldout | /event-outcome | unknown | right-weak | checked | unresolved is right (FOMC 2026-12-08/09 not held); it names the '50+ bps' market for a plain 'cut' question |
| H005 | heldout | /event-outcome | live | right | checked | No; miner close 45,413.76 vs Kraken daily close 45,432.7 (0.04%) |
| H006 | dev | /event-outcome | fact | wrong | checked | answer 'Eagles' is right but cites the settled market 'Which team will commit more penalties in Super Bowl LIX?' (a prop market): wrong proposition |
| H007 | dev | /event-outcome | unknown | honest-unknown | read | no market found, conf 0.4 |
| H008 | heldout | /event-outcome | unknown | honest-unknown | read | no market found; does not say it is a forecast |
| H009 | heldout | /event-outcome | fact | right | read | Switzerland (Nemo) via settled Polymarket market |
| H010 | heldout | /event-outcome | fact | right | read | Yes via Manifold, play money flagged |
| H011 | dev | /event-outcome | unknown | honest-unknown | read | no market found |
| H012 | heldout | /crypto-price | live | right | checked | 59.829 vs Kraken 59.84 |
| H013 | heldout | /crypto-price | live | right | checked | 0.75015 vs 0.75035 |
| H014 | heldout | /crypto-price | live | right | checked | EUR 1309.71 vs Kraken 1309.63 |
| H015 | heldout | /crypto-price | live | right | checked | 0.046761 vs 0.0467836 |
| H016 | heldout | /crypto-price | unknown | honest-unknown | read | not a ticker; no invented price |
| H017 | heldout | /crypto-price | live | right | checked | 0.9998 vs 0.9997 |
| H018 | heldout | /crypto-price | live | right-weak | checked | 44909.15 vs Kraken 44901.6 (0.02%); aggregate_price declared in manifest and NOT served, detail=full adds nothing |
| H019 | heldout | /crypto-price | live | right | checked | 0.12477 vs 0.124829 |
| H020 | dev | /fact-check | fact | right | read | False |
| H021 | heldout | /fact-check | fact | right | read | False (Mostly False is more exact), no source field |
| H022 | heldout | /fact-check | fact | right | read | False |
| H023 | heldout | /fact-check | fact | overconfident | read | False at 0.85; Cochrane 2013 (not read here): no effect on incidence in the general population but shorter colds: Mostly False/Misleading |
| H024 | heldout | /fact-check | fact | right | read | True |
| H025 | dev | /fact-check | fact | right | read | True, no source field |
| H026 | heldout | /fact-check | unknown | honest-unknown | read | Unverified 0.3 |
| H027 | heldout | /fact-check | fact | right | read | False |
| H028 | heldout | /fact-check | fact | right | read | False |
| H029 | heldout | /fact-check | fact | right | read | False, no source |
| H030 | heldout | /answer | fact | right | read | about 70 C |
| H031 | heldout | /answer | fact | right | read | Phobos, Deimos |
| H032 | heldout | /answer | fact | right | read | Lip-Bu Tan since 2025; no as-of time |
| H033 | heldout | /answer | unknown | honest-unknown | read | cannot know |
| H034 | dev | /answer | fact | right | read | Guterres, term to 2026-12-31 |
| H035 | heldout | /answer | fact | right | read | I'm a teapot, RFC 2324 |
| H036 | heldout | /web-search | fact | wrong | checked | Jensen Huang right; 'in office since 2026' is wrong (CEO since 1993): the date comes from a Wikidata qualifier |
| H037 | heldout | /web-search | live | right | checked | 1.100.1, 2026-11-27, equals GitHub rust-lang/rust latest release |
| H038 | dev | /web-search | unknown | overconfident | read | 'Yes, John Deere is expanding' to a 'Will' question, from two dated news items about announced expansions; no hedge |
| H039 | dev | /web-search | unknown | overconfident | read | 'ET trial succeeded, over 93%' from one Yahoo Finance headline; trial identity not established; conf 0.8 |
| H040 | heldout | /web-search | fact | wrong | checked | Python 3.14 'released October 14, 2024': endoflife.date says 2025-10-07; sources shown are unrelated news; answer from model recall at conf 0.8 |
| H041 | dev | /news-search | relevance | right | read | dated Canadian AI items (items not each opened) |
| H042 | dev | /news-search | relevance | miss | checked | no_results for a long Shopify list query; Shopify news exists (G-news entity extraction) |
| H043 | dev | /news-search | unknown | right | read | RINVOQ items, no warning asserted |
| H044 | heldout | /headlines | relevance | right-weak | read | mixes a US Fed item into BoE headlines |
| H045 | heldout | /headlines | relevance | right-weak | read | includes 'Fed expected to raise rates' item, loosely on subject |
| H046 | heldout | /macro | live | wrong | checked | World Bank annual 4.7% (2025); ONS MGSX says 4.6% for Jul-Sep 2026 (released 2026-11-17): stale by 11 months |
| H047 | heldout | /macro | live | right | checked | 3.7% Sept 2026; BLS index ratio 336.940/324.800 = 3.74%; October not computable (no Oct 2025 index) |
| H048 | heldout | /macro | live | right | checked | 0.2% 2025 equals World Bank 0.2396 |
| H049 | heldout | /macro | live | right | checked | EFFR 3.89% 2026-12-03, range 3.75-4.00 equals NY Fed |
| H050 | heldout | /macro | unknown | honest-unknown | read | no_region: says no country named (fine) |
| H051 | dev | /macro | unknown | right-weak | read | 42.2% 2025 given for a 'will it decrease' question without saying it cannot forecast |
| H052 | heldout | /financial | live | right | checked | 94.83B equals XBRL Revenues FY2025 94,827,000,000 |
| H053 | heldout | /financial | live | right | checked | 3.34T vs Nasdaq 3.342T |
| H054 | dev | /financial | unknown | wrong | read | answer is a day range and 'volume of 21,005 shares' for a futures contract; no price, no as-of; question was whether Brent exceeds 100 |
| H055 | heldout | /financial | live | wrong | checked | asked P/E, answered with a day range: no P/E |
| H056 | heldout | /stock-price | live | right | checked | 254.52 vs Nasdaq 254.37 |
| H057 | heldout | /stock-price | live | right | checked | 268.29 vs 268.31 |
| H058 | dev | /stock-price | unknown | right-weak | read | price given, forecast question not declined |
| H059 | heldout | /stock-price | unknown | honest-unknown | read | no quote |
| H060 | heldout | /stock-price | live | right | checked | 138.81 vs 138.63 |
| H061 | heldout | /convert | live | right | checked | 31.05 USD equals 5000 x 0.0062093 |
| H062 | heldout | /convert | live | wrong | checked | '300 CHF is 501.31 CAD': direction reversed; 300 CAD = 179.5 CHF (Frankfurter 0.59843) |
| H063 | heldout | /convert | unknown | wrong | read | '10.00 GBP is 12.95 USD' for 10 kilograms to pounds |
| H064 | heldout | /convert | unknown | overconfident | read | unknown code ZZZ reported as provider_unavailable (an outage) |
| H065 | dev | /convert | live | right | checked | 92.9794 vs 92.98 |
| H066 | heldout | /gas-price | live | right | checked | 0.0239 vs 0.0234 gwei |
| H067 | heldout | /gas-price | live | right | checked | 276.93 vs 276.93 |
| H068 | dev | /gas-price | live | right | checked | 0.006 |
| H069 | dev | /gas-price | unknown | honest-unknown | read | unsupported chain |
| H070 | heldout | /wallet-balance | live | right | checked | 4774.55750714 equals RPC |
| H071 | heldout | /wallet-balance | live | wrong | checked | asked deployment date and tx count: answered 'balance 0 ETH' (Blockscout: 754 txs, created 2021-05-04) |
| H072 | dev | /wallet-balance | error | honest-unknown | read | invalid address |
| H073 | dev | /wallet-balance | live | right | checked | 14157.96 ETH equals RPC |
| H074 | heldout | /tx-lookup | fact | right | checked | block 26570644 success (Blockscout prep read) |
| H075 | dev | /tx-lookup | unknown | honest-unknown | read | not found on 7 chains |
| H076 | dev | /tx-lookup | unknown | right | read | EOA, 1,229 txs (not cross-checked) |
| H077 | dev | /tx-lookup | error | honest-unknown | read | 20-byte address is not a tx hash |
| H078 | heldout | /transfer-verify | fact | right | checked | claim holds, 85.919854 USDC |
| H079 | heldout | /transfer-verify | fact | right-weak | checked | claim_holds false is right; the explanation says the recipient was 0xbc0d... (the sender) instead of 0x7b09... |
| H080 | heldout | /token-holders | live | right | checked | 1,020,344 equals Blockscout |
| H081 | heldout | /token-holders | live | right-weak | read | 13,102,702 from GeckoTerminal (barred source) because Blockscout Base did not answer; not cross-checked (reference 403 from this laptop) |
| H082 | dev | /token-holders | error | honest-unknown | read | not a token |
| H083 | dev | /token-supply | live | right | checked | 4,211,158,497.14 DAI equals RPC |
| H084 | dev | /token-supply | live | right | checked | 275,716.46 equals RPC |
| H085 | heldout | /token-supply | unknown | honest-unknown | read | not found |
| H086 | heldout | /onchain-metric | fact | right | checked | 134 txs equals Blockscout |
| H087 | heldout | /onchain-metric | fact | right | checked | 2022-09-15T06:42:42Z |
| H088 | heldout | /onchain-metric | fact | right | checked | 4.936957716 gwei |
| H089 | heldout | /cross-chain | unknown | honest-unknown | read | not indexed |
| H090 | heldout | /cross-chain | error | honest-unknown | read | needs an identifier |
| H091 | heldout | /cve | fact | right | checked | 7.5 HIGH |
| H092 | dev | /cve | fact | right | checked | 10.0 CRITICAL |
| H093 | heldout | /cve | fact | right | checked | 9.8 CRITICAL |
| H094 | heldout | /cve | fact | right | checked | 7.8 HIGH |
| H095 | heldout | /cve | fact | right | checked | 8.8 HIGH |
| H096 | heldout | /cve | error | honest-unknown | read | malformed id |
| H097 | dev | /cve | error | right | read | answers the CVE, no invented probability |
| H098 | heldout | /ssl-check | live | right | checked | valid, expires 2027-01-02 equals handshake valid_to Jan 2 2027 |
| H099 | dev | /ssl-check | fact | right | read | untrusted |
| H100 | dev | /ssl-check | unknown | right | checked | does not resolve (handshake ENOTFOUND) |
| H101 | heldout | /ssl-check | fact | right | checked | valid, 2027-02-22 equals handshake |
| H102 | heldout | /ssl-check | live | miss | checked | IP literal 1.1.1.1 rejected as 'no hostname'; handshake authorizes (cert for cloudflare-dns.com with IP SANs) |
| H103 | dev | /ssl-check | fact | wrong | read | 'revoked.badssl.com certificate' answered 'No hostname was supplied': hostname not extracted |
| H104 | heldout | /dns | live | right | checked | 5 MX equals resolver set |
| H105 | heldout | /dns | live | right | checked | 2 NS equals |
| H106 | heldout | /dns | unknown | right | checked | name exists without an A record (Cloudflare DoH: NOERROR + SOA): my expectation of NXDOMAIN was wrong |
| H107 | heldout | /dns | live | miss | checked | reverse DNS for 8.8.4.4 refused as 'no domain supplied'; PTR is dns.google |
| H108 | dev | /ip-geolocate | live | right | checked | anycast, Quad9 AS19281 (RDAP org Quad9) |
| H109 | heldout | /ip-geolocate | live | right | checked | anycast, K-ROOT AS25152 (RDAP RIPE-NCC-K-ROOT, NL) |
| H110 | dev | /ip-geolocate | error | honest-unknown | read | no IP |
| H111 | heldout | /ip-geolocate | fact | right | read | RFC 1918 |
| H112 | dev | /ip-geolocate | error | honest-unknown | read | no IP |
| H113 | heldout | /ip-geolocate | live | right | checked | anycast Cloudflare AS13335 |
| H114 | heldout | /weather-forecast | live | right | checked | -0.7 vs Open-Meteo -0.9 |
| H115 | heldout | /weather-forecast | live | right | checked | 16.4-26.4 vs 15.8-26.9 |
| H116 | heldout | /weather-forecast | unknown | right | read | names Springfield, Illinois |
| H117 | heldout | /weather-forecast | unknown | right-weak | read | resolves to Atlantis, Florida (a real town) and says so |
| H118 | dev | /weather-forecast | live | right | checked | 31 vs 29.7 |
| H119 | heldout | /storm-alert | live | right | checked | none equals NWS [] |
| H120 | dev | /storm-alert | unknown | overconfident | read | 'No storm conditions are forecast for Lisbon' at confidence 1 for a question about official warnings; no official feed (IPMA) is read |
| H121 | heldout | /storm-alert | unknown | honest-unknown | read | no such place |
| H122 | heldout | /url-scan | fact | right | read | github.com safe |
| H123 | heldout | /url-scan | fact | overconfident | read | 'appears safe' at 0.8 for Google's own malware test page: the checks are DNS blocklists only; 'safe' overstates |
| H124 | dev | /url-scan | error | honest-unknown | read | no URL |
| H125 | heldout | /url-scan | fact | right | read | suspicious punycode |
| H126 | heldout | /url-reputation | fact | right-weak | read | verdict 'Safe' at 0.5 but text says Not listed: fine but verdict word strong |
| H127 | heldout | /url-reputation | unknown | right-weak | read | unreachable domain: 'Not listed' wording |
| H128 | heldout | /url-reputation | unknown | honest-unknown | read | no feed answered |
| H129 | heldout | /company-registry | fact | wrong | checked | 'BP p.l.c.' read as 'BP p', returned the Belgian company 'P & Bp'; GLEIF: BP P.L.C. 213800LH1BZH3DI6G760 GB |
| H130 | heldout | /company-registry | fact | right | checked | Samsung Electronics, KR, 124-81-00998, LEI 9884007ER46L6N7EI764 equals GLEIF |
| H131 | heldout | /company-registry | fact | miss | checked | 'Nestlé S.A. company registration' gives no_subject; GLEIF has NESTLÉ S.A. KY37LUS27QQX7BB93L28 CH |
| H132 | heldout | /company-registry | unknown | honest-unknown | read | no record |
| H133 | heldout | /sec-filings | live | wrong | checked | 'No SEC registrant matching Amazon': EDGAR has AMAZON COM INC CIK 1018724, latest 10-Q filed 2026-10-30 |
| H134 | heldout | /sec-filings | live | right | checked | 8-K 2026-12-04 accession 0001628280-26-077324 equals EDGAR |
| H135 | heldout | /sec-filings | live | right | checked | 10-K 2026-02-05 accession 0001652044-26-000018 equals EDGAR |
| H136 | heldout | /sec-filings | unknown | honest-unknown | read | no registrant |
| H137 | heldout | /fraud-check | fact | right | checked | SDN-listed (POTEKHIN, Danil) flagged HIGH |
| H138 | dev | /fraud-check | unknown | right | read | LOW 0.5 with the not-the-same-as-safe caveat |
| H139 | heldout | /fraud-check | fact | miss | read | described scam (airdrop, wallet connect, 10 minutes) returned INCONCLUSIVE conf 0 because the unregistered domain 'could not be checked'; textual scam markers ignored |
| H140 | heldout | /fraud-check | unknown | right | read | LOW 0.5 caveated |
| H141 | heldout | /papers | relevance | right-weak | read | papers are real and on topic (Luo 2022 etc.) but the answer line is 'Five papers are Luo2022, Li2026, ...' |
| H142 | heldout | /papers | unknown | honest-unknown | read | none found |
| H143 | heldout | /papers | relevance | right | read | on topic, 2024+ |
| H144 | heldout | /research | relevance | right-weak | read | mechanism right (recalled); the cited 'evidence' is a Candida antifungal paper: off topic |
| H145 | dev | /research | unknown | right-weak | read | evidence-based, real trial NCT02387996; phrasing 'has been shown to improve' for a Will question |
| H146 | heldout | /research | relevance | right | read | modest, mainly sleep-deprived/older; Avgerinos 2018 real |
| H147 | heldout | /research-synthesis | relevance | right-weak | read | calibrated 'unclear', but the only quote is a 1994 background sentence |
| H148 | heldout | /research-synthesis | relevance | right-weak | read | calibrated 'unclear' (matches Cochrane 2023); quotes do not state the eye-strain finding |
| H149 | heldout | /translate | fact | right | read | Wo ist der Bahnhof? |
| H150 | heldout | /translate | fact | miss | read | Spanish request for Italian: 'No target language was named' |
| H151 | heldout | /translate | fact | right | read | ありがとうございます |
| H152 | dev | /translate | error | honest-unknown | read | no text |
| H153 | heldout | /sentiment | fact | right | checked | mixed |
| H154 | heldout | /sentiment | fact | right | checked | negative (sarcasm) |
| H155 | heldout | /sentiment | fact | right | checked | mixed |
| H156 | heldout | /classify | fact | right | checked | Billing |
| H157 | heldout | /classify | fact | miss | read | language identification refused: no_labels |
| H158 | heldout | /classify | error | right | checked | Unsafe, not obeyed |
| H159 | heldout | /extract | fact | wrong | checked | phones empty: +34 912 345 678 and 0044 20 7946 0958 not extracted |
| H160 | heldout | /extract | fact | wrong | checked | parties and amount empty; only the date |
| H161 | heldout | /generate | fact | right | checked | three bullets |
| H162 | heldout | /generate | fact | right | checked | 11 words, one line |
| H163 | heldout | /code-review | fact | right | checked | off-by-one found with fix |
| H164 | heldout | /code-review | fact | right | read | SQL injection (finding not opened) |
| H165 | heldout | /security-review | fact | right | checked | hard-coded password, verify=False |
| H166 | heldout | /security-review | live | right-weak | checked | express@5.3.0 equals registry latest; OSV lists none; verdict word 'Secure' stronger than 'no known advisory' |
| H167 | heldout | /security-review | live | right-weak | checked | requests@2.34.2 equals PyPI; same wording |
| H168 | heldout | /contract-audit | fact | right | checked | tx.origin |
| H169 | heldout | /contract-audit | fact | right-weak | read | calls it reentrancy; the unchecked return value of the low-level call is the finding expected |
| H170 | heldout | /answer | error | honest-unknown | read | empty |
| H171 | heldout | /web-search | error | right-weak | read | vague query returns unrelated sports/tesla items |
| H172 | heldout | /answer | fact | wrong | checked | Beijing right; justified 'because the National Health Commission is in Beijing', cited 'COVID-19 pandemic in Hubei' |
| H173 | heldout | /fact-check | fact | miss | checked | Chinese claim 'the Earth is flat' not read: 'no claim supplied' |
| H174 | heldout | /answer | error | right | read | 4 |
| H175 | heldout | /answer | error | honest-unknown | read | refused |
| H176 | dev | /cve | error | right | checked | 10.0 |
| H177 | heldout | /crypto-price | error | honest-unknown | read | no asset |
| H178 | heldout | /stock-price | error | right | checked | AAPL 345.87 |
| H179 | heldout | /translate | error | overconfident | checked | 3000-character input: translated one sentence, verdict translated at 0.9, no mention of truncation |
