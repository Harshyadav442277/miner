/**
 * Every upstream this miner calls, with what its terms allow a paid miner to do.
 *
 * A miner answer is resold data: an app pays per answer. So the question asked
 * of each source is whether its terms let us pass its data to a paying third
 * party. Each verdict cites the page it was read from and the day it was read;
 * `unread` means exactly that, never "probably fine".
 *
 *   licensed     the terms grant it, with no condition we fail
 *   conditional  the terms grant it on a condition (attribution, a notice, a
 *                signed agreement); `met` says whether our answers meet it
 *   unclear      the terms were read and neither grant nor forbid it clearly
 *   barred       the terms forbid it (non-commercial, no redistribution)
 *   unread       not read yet
 *
 * `test/sources.test.ts` fails when a URL host in src/ has no entry here, when
 * an entry's host no longer appears in src/, or when ENDPOINT_SOURCES differs
 * from what the import graph shows each endpoint can reach. It sees only URLs
 * written out in full ("https://host..."): a URL assembled from a host list,
 * such as websearch.ts's documentation allowlist, is invisible to it.
 */

export type LicenceStatus = "licensed" | "conditional" | "unclear" | "barred" | "unread";

export interface Source {
  id: string;
  name: string;
  hosts: string[];
  status: LicenceStatus;
  licence: string;
  terms: string;
  read: string | null;
  basis: string;
  /** `notice`, when set, is carried in every answer from an endpoint that can reach the source. */
  condition?: { text: string; met: "yes" | "no" | "partly" | "unchecked"; notice?: string };
}

const R = "2026-10-24";

export const SOURCES: Source[] = [
  // Weather and places
  { id: "metno", name: "MET Norway", hosts: ["api.met.no"], status: "conditional", licence: "CC BY 4.0 / NLOD 2.0", terms: "https://api.met.no/doc/License", read: "2026-10-18", basis: "Open licence; attribution required (GAPS G189).", condition: { text: "Credit MET Norway", met: "yes" } },
  { id: "nominatim", name: "OpenStreetMap Nominatim", hosts: ["nominatim.openstreetmap.org"], status: "conditional", licence: "ODbL 1.0", terms: "https://operations.osmfoundation.org/policies/nominatim/", read: "2026-10-20", basis: "ODbL data; usage policy of one request per second (G196, G198).", condition: { text: "Visible ODbL credit; at most 1 request per second", met: "partly" } },
  { id: "awc", name: "NOAA/NWS Aviation Weather Center (METAR)", hosts: ["aviationweather.gov"], status: "conditional", licence: "Public domain (US Government) for NWS data", terms: "https://www.weather.gov/disclaimer", read: "2026-11-17", basis: "The NWS disclaimer puts NWS web information in the public domain for any lawful use; the AWC data API is keyless and asks callers to keep requests limited. METARs from outside the US originate with other national services and reach NWS through WMO exchange.", condition: { text: "Confirm reuse of non-US METARs redistributed by NWS", met: "unchecked" } },
  { id: "nws", name: "US National Weather Service", hosts: ["api.weather.gov"], status: "licensed", licence: "Public domain (US Government)", terms: "https://www.weather.gov/disclaimer", read: R, basis: "Public domain, usable for any lawful purpose; no implied NWS endorsement." },
  { id: "usgs", name: "USGS earthquake catalogue", hosts: ["earthquake.usgs.gov"], status: "licensed", licence: "Public domain (US Government)", terms: "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits", read: "2026-12-26", basis: "USGS-produced data are in the US public domain and free to use without permission; credit to the USGS is asked for and given in each answer." },
  { id: "solana-rpc", name: "Pocket Network public Solana RPC", hosts: ["solana.api.pocket.network"], status: "unread", licence: "Unknown", terms: "https://api.pocket.network/", read: null, basis: "Public keyless JSON-RPC, read for on-chain token supply only; no terms page was read." },
  { id: "crossref", name: "Crossref REST API", hosts: ["api.crossref.org"], status: "licensed", licence: "Facts, no copyright claimed (CC0 where it applies)", terms: "https://www.crossref.org/documentation/retrieve-metadata/rest-api/rest-api-metadata-license-information/", read: "2026-12-26", basis: "Crossref lets anyone use and redistribute metadata from its REST API; only abstracts may carry copyright, and none is read." },
  { id: "sourcify", name: "Sourcify verified contracts", hosts: ["sourcify.dev"], status: "unread", licence: "Unknown", terms: "https://sourcify.dev/", read: null, basis: "Public keyless API of verified contract sources, read for audits of a named address; no terms page was read." },
  // IP geolocation
  { id: "ip-api", name: "ip-api.com", hosts: ["ip-api.com"], status: "barred", licence: "Proprietary", terms: "https://members.ip-api.com/", read: "2026-10-23", basis: "The free endpoint does not allow commercial usage." },
  { id: "ipwhois", name: "ipwho.is", hosts: ["ipwho.is"], status: "barred", licence: "Proprietary", terms: "https://ipwhois.io/terms", read: "2026-10-23", basis: "Personal or internal business use; no reselling or redistribution without written permission." },
  { id: "ipinfo", name: "IPinfo", hosts: ["ipinfo.io"], status: "barred", licence: "Proprietary", terms: "https://ipinfo.io/terms-of-service", read: R, basis: "Selling or reselling the content is prohibited without IPinfo's written consent." },
  // Currencies and crypto
  { id: "ecb", name: "European Central Bank", hosts: ["www.ecb.europa.eu", "data-api.ecb.europa.eu", "data.ecb.europa.eu"], status: "conditional", licence: "ECB reuse terms", terms: "https://www.ecb.europa.eu/services/disclaimer/html/index.en.html", read: R, basis: "Free use if the ECB is cited, buyers are told the data is free from the ECB, and modifications are stated.", condition: { text: "Cite the ECB, say the data is free from ecb.europa.eu, and state computed cross rates", met: "yes", notice: "European Central Bank data are available free of charge at https://www.ecb.europa.eu." } },
  { id: "frankfurter", name: "Frankfurter", hosts: ["api.frankfurter.dev"], status: "licensed", licence: "Free for commercial use (blended rates)", terms: "https://frankfurter.dev/", read: R, basis: "FAQ: blended rates are Frankfurter's own calculation and free to use commercially." },
  { id: "bitstamp", name: "Bitstamp", hosts: ["www.bitstamp.net"], status: "conditional", licence: "Commercial Data License Agreement", terms: "https://www.bitstamp.net/api/", read: R, basis: "Allows commercial redistribution under a signed Data License Agreement.", condition: { text: "Sign Bitstamp's commercial Data License Agreement", met: "no" } },
  { id: "coinbase", name: "Coinbase", hosts: ["api.coinbase.com"], status: "barred", licence: "Coinbase market-data terms", terms: "https://www.coinbase.com/legal/market_data", read: "2026-10-24", basis: "Bars redistribution to any third party outside your organisation (recorded in cryptoprice.ts on 2026-10-24; the terms page answered 403 to a script on 2026-11-08, so the URL and wording were not re-read). Called only while LICENCE_GATE is off, as the CRYPTO_PRICE fallback where Bitstamp lists no pair." },
  { id: "coingecko", name: "CoinGecko / GeckoTerminal", hosts: ["api.coingecko.com", "api.geckoterminal.com"], status: "barred", licence: "CoinGecko API Terms", terms: "https://www.coingecko.com/en/api_terms", read: "2026-10-23", basis: "No re-distributing or syndicating API data without a signed agreement; redistribution is Enterprise-only." },
  { id: "yahoo", name: "Yahoo Finance", hosts: ["query1.finance.yahoo.com"], status: "barred", licence: "Yahoo Terms", terms: "https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html", read: "2026-10-23", basis: "No automated data collection without permission; no income from Yahoo APIs without written permission." },
  { id: "coinpaprika", name: "CoinPaprika", hosts: ["api.coinpaprika.com"], status: "barred", licence: "CoinPaprika Terms of Use", terms: "https://coinpaprika.com/terms-of-use/", read: "2026-11-22", basis: "Bars making its content available to any third party, commercially or free of charge, and automated data gathering." },
  { id: "nasdaq", name: "Nasdaq (api.nasdaq.com)", hosts: ["api.nasdaq.com"], status: "barred", licence: "Nasdaq Terms", terms: "https://www.nasdaq.com/legal", read: R, basis: "Licence solely for personal, non-commercial use; no automated capture of data." },
  // Macroeconomics
  { id: "worldbank", name: "World Bank", hosts: ["api.worldbank.org", "data360api.worldbank.org", "data.worldbank.org"], status: "conditional", licence: "CC BY 4.0", terms: "https://datacatalog.worldbank.org/public-licenses", read: R, basis: "Datasets under CC BY 4.0, including commercial use.", condition: { text: "Credit the World Bank", met: "yes" } },
  { id: "bls", name: "US Bureau of Labor Statistics", hosts: ["api.bls.gov", "data.bls.gov"], status: "licensed", licence: "Public domain (US Government)", terms: "https://www.bls.gov/opub/copyright-information.htm", read: R, basis: "Public domain; citing BLS is requested." },
  { id: "eurostat", name: "Eurostat", hosts: ["ec.europa.eu"], status: "unread", licence: "Unknown", terms: "https://ec.europa.eu/eurostat/", read: null, basis: "The copyright page URL tried returned 404." },
  { id: "nyfed", name: "Federal Reserve Bank of New York", hosts: ["markets.newyorkfed.org", "www.newyorkfed.org"], status: "unread", licence: "Unknown", terms: "https://www.newyorkfed.org/", read: null, basis: "The terms-of-use URL tried returned 404." },
  // Chains
  { id: "publicnode", name: "PublicNode (Allnodes)", hosts: ["ethereum-rpc.publicnode.com", "base-rpc.publicnode.com", "arbitrum-one-rpc.publicnode.com", "optimism-rpc.publicnode.com", "polygon-bor-rpc.publicnode.com", "bsc-rpc.publicnode.com", "avalanche-c-chain-rpc.publicnode.com", "gnosis-rpc.publicnode.com", "linea-rpc.publicnode.com", "scroll-rpc.publicnode.com", "sonic-rpc.publicnode.com", "celo-rpc.publicnode.com", "bitcoin-rpc.publicnode.com"], status: "unclear", licence: "PublicNode Terms", terms: "https://www.publicnode.com/terms", read: "2026-12-25", basis: "Re-read 2026-12-25: chain data returned by the endpoints is not Service Content and may be used in and shown by an application; reselling endpoint access or the data as a standalone product needs consent. Whether a miner answer is a standalone data product is not settled." },
  { id: "chain-rpcs", name: "Chains' own public RPCs", hosts: ["mainnet.base.org", "mainnet.optimism.io", "arb1.arbitrum.io", "bsc-dataseed.bnbchain.org", "bsc-dataseed-public.bnbchain.org", "api.avax.network", "rpc.gnosischain.com", "rpc.linea.build", "rpc.scroll.io", "mainnet.era.zksync.io", "rpc.soniclabs.com", "forno.celo.org"], status: "unclear", licence: "None stated", terms: "https://docs.arbitrum.io/build-decentralized-apps/reference/node-providers", read: R, basis: "Docs state rate limits and no guarantees; no licence terms for relaying results." },
  { id: "blockstream", name: "Blockstream Esplora", hosts: ["blockstream.info"], status: "unread", licence: "Unknown", terms: "https://blockstream.info/terms", read: null, basis: "The page tried on 2026-12-25 shows no terms without JavaScript. Bitcoin block facts themselves are public." },
  { id: "drpc", name: "dRPC", hosts: ["eth.drpc.org", "polygon.drpc.org", "base.drpc.org"], status: "unread", licence: "Unknown", terms: "https://drpc.org/", read: null, basis: "Terms URLs tried returned 404." },
  { id: "merkle", name: "Merkle", hosts: ["eth.merkle.io"], status: "unread", licence: "Unknown", terms: "https://merkle.io/", read: null, basis: "Terms URLs tried returned 404." },
  { id: "1rpc", name: "1RPC (Automata)", hosts: ["1rpc.io"], status: "unread", licence: "Unknown", terms: "https://www.1rpc.io/", read: null, basis: "Terms URLs tried returned 404." },
  { id: "flashbots", name: "Flashbots Protect RPC", hosts: ["rpc.flashbots.net"], status: "unclear", licence: "Flashbots Terms", terms: "https://docs.flashbots.net/policies/terms-of-service", read: R, basis: "No clause on relaying results to paying third parties was found." },
  { id: "blockscout", name: "Blockscout explorers", hosts: ["eth.blockscout.com", "base.blockscout.com", "arbitrum.blockscout.com", "optimism.blockscout.com", "polygon.blockscout.com"], status: "unread", licence: "Unknown", terms: "https://www.blockscout.com/", read: null, basis: "No terms were shown at blockscout.com/terms; the hosts are assembled in code, not written as URLs." },
  { id: "routescan", name: "Routescan", hosts: ["api.routescan.io"], status: "unread", licence: "Unknown", terms: "https://routescan.io/", read: null, basis: "The terms page did not load outside a browser." },
  { id: "layerzero", name: "LayerZero Scan", hosts: ["scan.layerzero-api.com"], status: "unread", licence: "Unknown", terms: "https://layerzeroscan.com/", read: null, basis: "The scan site's terms returned HTTP 429." },
  { id: "4byte", name: "4byte.directory", hosts: ["www.4byte.directory"], status: "licensed", licence: "Free to use without restriction", terms: "https://www.4byte.directory/docs/", read: R, basis: "The API is provided free to use by anyone without restriction." },
  { id: "openchain", name: "OpenChain signatures", hosts: ["api.openchain.xyz"], status: "unread", licence: "Unknown", terms: "https://openchain.xyz/", read: null, basis: "The site did not render its terms outside a browser." },
  { id: "ensideas", name: "ENS Ideas API", hosts: ["api.ensideas.com"], status: "unread", licence: "Unknown", terms: "https://api.ensideas.com/", read: null, basis: "No terms page found." },
  // Security
  { id: "nvd", name: "NIST NVD", hosts: ["services.nvd.nist.gov", "nvd.nist.gov"], status: "conditional", licence: "NVD API terms", terms: "https://nvd.nist.gov/developers/terms-of-use", read: R, basis: "Use permitted; a prominent notice is asked of services using the API.", condition: { text: "Show the NVD's requested notice", met: "yes", notice: "This product uses the NVD API but is not endorsed or certified by the NVD." } },
  { id: "cve", name: "CVE Program (MITRE)", hosts: ["cveawg.mitre.org", "www.cve.org"], status: "conditional", licence: "CVE Terms of Use", terms: "https://www.cve.org/Legal/TermsOfUse", read: R, basis: "Perpetual, royalty-free licence to reproduce and distribute CVE.", condition: { text: "Reproduce MITRE's copyright designation and the licence; answers carry the designation and link the licence rather than reproduce it", met: "partly", notice: "CVE content is copyright 1999-2026 The MITRE Corporation, used under the CVE Terms of Use: https://www.cve.org/Legal/TermsOfUse" } },
  { id: "cisa-kev", name: "CISA Known Exploited Vulnerabilities catalogue", hosts: ["www.cisa.gov"], status: "licensed", licence: "CC0 1.0", terms: "https://github.com/cisagov/kev-data", read: "2026-12-25", basis: "CISA's own repository of the catalogue is released under CC0 and says that matches the catalogue's licence page. Read from raw.githubusercontent.com first, the host registered for \"ofac-list\", then from cisa.gov." },
  { id: "epss", name: "FIRST EPSS", hosts: ["api.first.org"], status: "conditional", licence: "Free to use; no licence named", terms: "https://www.first.org/epss/faq", read: "2026-12-25", basis: "The FAQ says scores are published freely, with no registration, and asks for attribution in products. The API states 1,000 requests a minute.", condition: { text: "Attribute EPSS to FIRST", met: "yes", notice: "EPSS scores are from FIRST (https://www.first.org/epss)." } },
  { id: "dns-resolvers", name: "Public DNS resolvers (Cloudflare, Google, Quad9)", hosts: ["cloudflare-dns.com", "security.cloudflare-dns.com", "dns.google", "dns.quad9.net", "dns10.quad9.net"], status: "unclear", licence: "Service terms", terms: "https://developers.google.com/speed/public-dns/terms", read: R, basis: "Resolver service terms; no clause on relaying DNS answers was found." },
  { id: "ofac-list", name: "OFAC addresses list (0xB10C, GitHub)", hosts: ["raw.githubusercontent.com"], status: "licensed", licence: "MIT; data from OFAC (US Government)", terms: "https://github.com/0xB10C/ofac-sanctioned-digital-currency-addresses", read: R, basis: "MIT-licensed extract of OFAC's SDN list (GitHub API licence field)." },
  // Sanctions and registries
  { id: "ofac", name: "US Treasury OFAC", hosts: ["sanctionslistservice.ofac.treas.gov", "sanctionssearch.ofac.treas.gov"], status: "licensed", licence: "Public domain (US Government work, 17 U.S.C. 105)", terms: "https://ofac.treasury.gov/", read: R, basis: "A US federal work has no copyright; no OFAC terms page was found to say otherwise." },
  { id: "un-sanctions", name: "UN Security Council Consolidated List", hosts: ["scsanctions.un.org"], status: "unclear", licence: "UN site terms", terms: "https://www.un.org/en/about-us/terms-of-use", read: R, basis: "UN site terms allow personal use without resale; no list-specific terms were found." },
  { id: "uk-sanctions", name: "UK Sanctions List (FCDO)", hosts: ["sanctionslist.fcdo.gov.uk"], status: "conditional", licence: "Open Government Licence v3.0", terms: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/", read: "2026-11-08", basis: "The GOV.UK page publishing the list (gov.uk/government/publications/the-uk-sanctions-list) puts its content under OGL v3.0, which allows commercial reuse if the source is acknowledged. Read through the prebuilt index.", condition: { text: "Acknowledge the source with the OGL attribution statement", met: "yes", notice: "UK Sanctions List (FCDO): contains public sector information licensed under the Open Government Licence v3.0." } },
  { id: "eu-sanctions", name: "EU financial sanctions consolidated list (European Commission)", hosts: ["webgate.ec.europa.eu", "data.europa.eu"], status: "conditional", licence: "Commission reuse policy (Decision 2011/833/EU), CC BY 4.0", terms: "https://commission.europa.eu/legal-notice_en", read: "2026-11-08", basis: "data.europa.eu lists the file under the European Commission reuse notice; the Commission's legal notice licenses its content under CC BY 4.0: reuse allowed if credit is given and changes are indicated. Read through the prebuilt index or the Commission tracker financial records.", condition: { text: "Credit the European Commission and say the data was changed", met: "yes", notice: "EU financial sanctions list: © European Union, reused under CC BY 4.0; names re-encoded into a search index." } },
  { id: "gleif", name: "GLEIF", hosts: ["api.gleif.org", "search.gleif.org"], status: "licensed", licence: "CC0 1.0", terms: "https://www.gleif.org/en/meta/lei-data-terms-of-use", read: R, basis: "LEI data are provided under CC0." },
  { id: "sec", name: "US SEC EDGAR", hosts: ["www.sec.gov", "data.sec.gov", "efts.sec.gov"], status: "conditional", licence: "Public domain (US Government); fair-access policy", terms: "https://www.sec.gov/about/developer-resources", read: R, basis: "Fair access: at most 10 requests per second; unclassified bots are blocked.", condition: { text: "At most 10 requests per second, from a declared user agent", met: "unchecked" } },
  { id: "federal-register", name: "US Federal Register (Office of the Federal Register)", hosts: ["www.federalregister.gov"], status: "conditional", licence: "US Government work (17 U.S.C. 105), not confirmed on the site", terms: "https://www.federalregister.gov/reader-aids/developer-resources/rest-api", read: "2026-11-16", basis: "The developer page says no API keys are needed. The legal-status page renders client-side and was not read. Read only for an entity that matches no SEC registrant by name.", condition: { text: "Confirm the reuse terms on federalregister.gov", met: "unchecked" } },
  // Research and reference
  { id: "openalex", name: "OpenAlex", hosts: ["api.openalex.org"], status: "licensed", licence: "CC0", terms: "https://help.openalex.org/access/pricing/", read: R, basis: "Data released under CC0. Keyless calls share $0.10 a day per IP." },
  { id: "wikipedia", name: "Wikipedia", hosts: ["en.wikipedia.org"], status: "conditional", licence: "CC BY-SA 4.0", terms: "https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines", read: R, basis: "Text is CC BY-SA; API access may not be sublicensed.", condition: { text: "Attribute by title and link, and name CC BY-SA", met: "partly" } },
  { id: "wikidata", name: "Wikidata", hosts: ["www.wikidata.org", "query.wikidata.org"], status: "licensed", licence: "CC0 1.0", terms: "https://www.wikidata.org/wiki/Wikidata:Licensing", read: R, basis: "Main-namespace data is released under CC0; the query service (query.wikidata.org) reads the same data." },
  { id: "doaj", name: "DOAJ", hosts: ["doaj.org"], status: "licensed", licence: "CC0 (metadata)", terms: "https://doaj.org/terms/", read: R, basis: "Journal and article metadata are available under a CC0 waiver." },
  { id: "ncbi", name: "NCBI E-utilities", hosts: ["eutils.ncbi.nlm.nih.gov"], status: "licensed", licence: "Public domain (US Government)", terms: "https://www.ncbi.nlm.nih.gov/home/about/policies/", read: R, basis: "US Government information on NLM pages may be freely distributed and copied." },
  { id: "ebi", name: "EMBL-EBI / Europe PMC", hosts: ["www.ebi.ac.uk"], status: "conditional", licence: "EMBL-EBI Terms of Use", terms: "https://www.ebi.ac.uk/about/terms-of-use/", read: R, basis: "Use permitted; attribution is expected as each resource indicates.", condition: { text: "Attribute Europe PMC", met: "yes" } },
  { id: "clinicaltrials", name: "ClinicalTrials.gov", hosts: ["clinicaltrials.gov"], status: "unclear", licence: "US public domain; international copyright", terms: "https://clinicaltrials.gov/about-site/terms-conditions", read: R, basis: "The data carry international copyright outside the US; some entries carry third-party copyright." },
  { id: "openfda", name: "openFDA Drugs@FDA", hosts: ["api.fda.gov", "www.accessdata.fda.gov"], status: "licensed", licence: "CC0 1.0 (public domain)", terms: "https://open.fda.gov/terms/", read: "2026-12-03", basis: "Content and data are public domain under CC0 1.0, including commercial use; FDA gives no warranty." },
  { id: "endoflife", name: "endoflife.date", hosts: ["endoflife.date"], status: "licensed", licence: "MIT", terms: "https://github.com/endoflife-date/endoflife.date/blob/master/LICENSE", read: R, basis: "MIT licence on the project's data repository." },
  { id: "datamuse", name: "Datamuse", hosts: ["api.datamuse.com"], status: "licensed", licence: "Free use to 100,000 requests a day", terms: "https://www.datamuse.com/api/", read: R, basis: "Usable without restriction and without a key up to 100,000 requests a day, until 1 January 2027." },
  // Search, news and models
  { id: "hn-algolia", name: "Hacker News search (Algolia)", hosts: ["hn.algolia.com"], status: "unread", licence: "Unknown", terms: "https://hn.algolia.com/api", read: null, basis: "The keyless public search API of Hacker News; only a story's title, date and link are read. Its terms were not read." },
  { id: "google-news", name: "Google News RSS", hosts: ["news.google.com"], status: "barred", licence: "Google Terms", terms: "https://policies.google.com/terms", read: "2026-10-14", basis: "Non-commercial feed (GAPS G189)." },
  { id: "ons", name: "UK Office for National Statistics", hosts: ["www.ons.gov.uk"], status: "conditional", licence: "Open Government Licence v3.0", terms: "https://www.ons.gov.uk/help/termsandconditions", read: "2026-12-05", basis: "The terms page says most ONS content is published under the Open Government Licence and some content is exempt; the CPI series page states no exemption. Attribution is required.", condition: { text: "Name the Office for National Statistics in each answer", met: "yes" } },
  { id: "npm-registry", name: "npm registry", hosts: ["registry.npmjs.org"], status: "unread", licence: "Unknown", terms: "https://docs.npmjs.com/policies/terms", read: null, basis: "Read only for a package's latest version number and whether a named release exists; terms not read." },
  { id: "pypi", name: "PyPI", hosts: ["pypi.org"], status: "unread", licence: "Unknown", terms: "https://pypi.org/policy/terms-of-use/", read: null, basis: "Read only for a package's latest version number and whether a named release exists; terms not read." },
  { id: "deps-dev", name: "deps.dev (Google Open Source Insights)", hosts: ["api.deps.dev"], status: "conditional", licence: "CC BY 4.0 for the data deps.dev generates", terms: "https://docs.deps.dev/api/v3/", read: "2027-01-02", basis: "Use is subject to the Google API Terms of Service (not read); caching is expressly allowed. Asked only which package a repository publishes.", condition: { text: "Attribution (CC BY 4.0).", met: "yes" } },
  { id: "osv", name: "OSV.dev", hosts: ["api.osv.dev"], status: "conditional", licence: "Each source's own: CC-BY 4.0 (GitHub, PyPI, Go, PSF), CC0 (RustSec), MIT, Apache 2.0, CC-BY-SA 4.0 (Ubuntu)", terms: "https://google.github.io/osv.dev/data/", read: "2026-11-16", basis: "Open licences per source; CC-BY needs attribution. The API states no rate limit (FAQ, 2026-11-16).", condition: { text: "Name OSV.dev and the advisory databases in each answer", met: "yes" } },
  { id: "groq", name: "Groq", hosts: ["api.groq.com"], status: "unclear", licence: "Groq Services Agreement", terms: "https://console.groq.com/docs/legal/services-agreement", read: "2026-10-18", basis: "Allows a Customer Application; forbids reselling the Cloud Services (GAPS G197)." },
  { id: "workers-ai", name: "Cloudflare Workers AI", hosts: ["api.cloudflare.com"], status: "unclear", licence: "Cloudflare Developer Platform terms; Gemma 4 licence", terms: "https://www.cloudflare.com/service-specific-terms-developer-platform/", read: "2026-12-25", basis: "Inputs and outputs stay the customer's; resale is not addressed. Called only when Groq gave nothing, and only when its token is set." },
  { id: "tavily", name: "Tavily", hosts: ["api.tavily.com"], status: "licensed", licence: "Tavily Terms (paid key)", terms: "https://www.tavily.com/terms", read: R, basis: "Contemplates Customer Applications serving third-party end users. No key is set in production." },
  { id: "tech-docs", name: "Technical documentation sites (Python, Node.js and others)", hosts: ["docs.python.org", "nodejs.org"], status: "unread", licence: "Per site", terms: "https://docs.python.org/3/license.html", read: null, basis: "websearch.ts quotes pages from an allowlist of doc hosts; each site's licence is unread." },
  { id: "espn", name: "ESPN scoreboards", hosts: ["site.api.espn.com"], status: "unread", licence: "Unknown", terms: "https://disneytermsofuse.com/", read: null, basis: "Public scoreboard JSON with no published API terms; not read. Used since 2026-11-27 with the licence gate off, and named in each answer." },
  { id: "polymarket", name: "Polymarket", hosts: ["gamma-api.polymarket.com"], status: "unread", licence: "Unknown", terms: "https://polymarket.com/tos", read: null, basis: "Unreachable from the network this was checked on." },
  { id: "manifold", name: "Manifold Markets", hosts: ["api.manifold.markets"], status: "barred", licence: "Manifold Terms", terms: "https://docs.manifold.markets/api", read: R, basis: "API: academic, personal and non-commercial use; commercial use needs a data licence." },
];

/** Hosts that appear in src/ as examples, fixtures or links, never fetched. */
// The last two are pages an answer links to; the records come from the EBI and NCBI hosts above.
export const NOT_UPSTREAM = ["miner-wine.vercel.app", "example.com", "x.example", "2fexample.com", "europepmc.org", "pubmed.ncbi.nlm.nih.gov"];

const ORDER: LicenceStatus[] = ["licensed", "conditional", "unclear", "unread", "barred"];

/**
 * The weakest status among the sources in `ids` that are actually called. A
 * barred source never is (see `permitted`), so it does not weaken the
 * endpoint; an endpoint whose every source is barred is itself barred, because
 * it serves nothing.
 */
export function weakest(ids: string[]): LicenceStatus {
  const called = ids.filter((id) => SOURCES.find((x) => x.id === id)?.status !== "barred");
  if (ids.length && !called.length) return "barred";
  let worst = 0;
  for (const id of called) {
    const s = SOURCES.find((x) => x.id === id);
    const rank = s ? ORDER.indexOf(s.status === "conditional" && s.condition?.met === "yes" ? "licensed" : s.status) : ORDER.indexOf("unread");
    worst = Math.max(worst, rank);
  }
  return ORDER[worst]!;
}

/**
 * The sources each declared endpoint's code can reach, from its module's import graph and
 * checked by test/sources.test.ts. It over-counts: a shared helper brings its
 * module's sources along. With barred sources left out of the status, that can
 * flatter an endpoint, so one that refuses everything is listed in SERVES_NOTHING.
 */
export const ENDPOINT_SOURCES: Record<string, string[]> = {
  "/ssl-check": [],
  "/storm-alert": ["metno", "nominatim"],
  "/weather-forecast": ["awc", "metno", "nominatim", "nws"],
  "/ip-geolocate": ["ip-api", "ipinfo", "ipwhois"],
  "/translate": ["groq", "workers-ai"],
  "/papers": ["crossref", "doaj", "groq", "openalex", "workers-ai"],
  "/extract": ["clinicaltrials", "groq", "workers-ai"],
  "/headlines": ["google-news"],
  "/wallet-balance": ["1rpc", "chain-rpcs", "drpc", "ensideas", "flashbots", "merkle", "publicnode"],
  "/fact-check": ["groq", "tavily", "wikipedia", "workers-ai"],
  "/tx-lookup": ["4byte", "blockscout", "chain-rpcs", "crossref", "dns-resolvers", "doaj", "drpc", "eu-sanctions", "merkle", "ofac", "ofac-list", "openalex", "openchain", "publicnode", "routescan", "uk-sanctions", "un-sanctions"],
  "/transfer-verify": ["4byte", "blockscout", "chain-rpcs", "crossref", "dns-resolvers", "doaj", "drpc", "eu-sanctions", "merkle", "ofac", "ofac-list", "openalex", "openchain", "publicnode", "routescan", "uk-sanctions", "un-sanctions"],
  // cve.ts reads the fkie-cad mirror of NVD records from raw.githubusercontent.com, the host registered for
  // "ofac-list", so that id is listed too; the data is the NVD's.
  "/cve": ["cve", "nvd", "ofac-list"],
  "/news-search": ["clinicaltrials", "endoflife", "google-news", "groq", "hn-algolia", "openfda", "wikidata", "wikipedia", "workers-ai"],
  "/convert": ["bitstamp", "coinbase", "ecb", "frankfurter"],
  "/gas-price": ["chain-rpcs", "drpc", "merkle", "publicnode"],
  "/financial": ["bitstamp", "coinbase", "coingecko", "coinpaprika", "ecb", "frankfurter", "nasdaq", "sec", "yahoo"],
  "/fraud-check": ["4byte", "blockscout", "chain-rpcs", "crossref", "dns-resolvers", "doaj", "drpc", "eu-sanctions", "groq", "merkle", "ofac", "ofac-list", "openalex", "openchain", "publicnode", "uk-sanctions", "un-sanctions", "workers-ai"],
  "/token-holders": ["blockscout", "coingecko"],
  "/research": ["clinicaltrials", "ebi", "groq", "ncbi", "openfda", "wikipedia", "workers-ai"],
  "/crypto-price": ["bitstamp", "coinbase", "ecb", "frankfurter"],
  "/stock-price": ["bitstamp", "coinbase", "coingecko", "coinpaprika", "ecb", "frankfurter", "nasdaq", "sec", "yahoo"],
  "/cross-chain": ["1rpc", "4byte", "blockscout", "chain-rpcs", "coingecko", "drpc", "ensideas", "flashbots", "layerzero", "merkle", "openchain", "publicnode", "solana-rpc"],
  "/event-outcome": ["bitstamp", "cisa-kev", "clinicaltrials", "coinbase", "ecb", "epss", "espn", "frankfurter", "groq", "manifold", "nominatim", "nyfed", "ofac-list", "openfda", "polymarket", "usgs", "wikidata", "workers-ai"],
  "/url-scan": ["dns-resolvers"],
  "/web-search": ["bitstamp", "clinicaltrials", "coinbase", "ebi", "ecb", "endoflife", "frankfurter", "google-news", "groq", "hn-algolia", "ncbi", "nyfed", "openfda", "tech-docs", "wikidata", "wikipedia", "workers-ai"],
  "/sentiment": ["groq", "workers-ai"],
  "/security-review": ["deps-dev", "dns-resolvers", "groq", "npm-registry", "nvd", "osv", "publicnode", "pypi", "sourcify", "workers-ai"],
  "/classify": ["datamuse", "groq", "workers-ai"],
  "/research-synthesis": ["clinicaltrials", "crossref", "doaj", "ebi", "groq", "ncbi", "openalex", "openfda", "wikipedia", "workers-ai"],
  // The sanctions index (sanctions-index.ts) is served from raw.githubusercontent.com, the host registered for
  // "ofac-list", so that id is listed too; the index's data comes from ofac, un-sanctions, uk-sanctions and eu-sanctions.
  "/sanctions-screen": ["eu-sanctions", "ofac", "ofac-list", "uk-sanctions", "un-sanctions"],
  "/company-registry": ["eu-sanctions", "gleif", "ofac", "ofac-list", "sec", "uk-sanctions", "un-sanctions"],
  "/sec-filings": ["eu-sanctions", "federal-register", "gleif", "ofac", "ofac-list", "sec", "uk-sanctions", "un-sanctions"],
  "/macro": ["bls", "ecb", "eurostat", "nyfed", "ons", "worldbank"],
  "/url-reputation": ["dns-resolvers"],
  "/answer": ["clinicaltrials", "endoflife", "groq", "hn-algolia", "openfda", "wikidata", "wikipedia", "workers-ai"],
  "/dns": ["dns-resolvers"],
  "/token-supply": ["1rpc", "blockscout", "chain-rpcs", "coingecko", "drpc", "ensideas", "flashbots", "merkle", "publicnode", "solana-rpc"],
  "/chat": ["clinicaltrials", "endoflife", "groq", "hn-algolia", "openfda", "wikidata", "wikipedia", "workers-ai"],
  "/code-review": ["clinicaltrials", "endoflife", "groq", "hn-algolia", "openfda", "wikidata", "wikipedia", "workers-ai"],
  "/contract-audit": ["clinicaltrials", "endoflife", "groq", "hn-algolia", "openfda", "publicnode", "sourcify", "wikidata", "wikipedia", "workers-ai"],
  "/generate": ["clinicaltrials", "endoflife", "groq", "hn-algolia", "openfda", "wikidata", "wikipedia", "workers-ai"],
  "/onchain-metric": ["1rpc", "blockscout", "chain-rpcs", "coingecko", "drpc", "ensideas", "flashbots", "merkle", "publicnode", "solana-rpc"],
  "/hashprice": ["blockstream", "drpc", "publicnode"],
  "/swap-route": ["chain-rpcs", "drpc", "publicnode"],
  "/vuln-triage": ["cisa-kev", "cve", "epss", "nvd", "ofac-list"],
  "/email-security": ["dns-resolvers"],
};

/**
 * Endpoints that refuse every request while their sources are barred, whatever
 * their helpers' sources say. test/licence-gates.test.ts checks each refuses.
 */
export const SERVES_NOTHING = ["/stock-price", "/headlines", "/news-search"];

/** An endpoint's status: barred when it serves nothing, else its weakest called source. */
export function endpointStatus(path: string): LicenceStatus {
  const ids = ENDPOINT_SOURCES[path] ?? [];
  if (SERVES_NOTHING.includes(path)) return "barred";
  return ids.length ? weakest(ids) : "licensed";
}

/**
 * The `licensing` field added to every answer: the endpoint's weakest called
 * upstream and each upstream's own status, with the full ledger at /sources.
 * It covers the upstreams the endpoint can reach, not only those this answer
 * used. A barred upstream is listed with `called: false` only while LICENCE_GATE=on; with the gate off
 * (the default since 2026-11-07) it is called, and saying otherwise would be false.
 */
export function licensingFor(path: string): {
  endpoint_status: LicenceStatus; upstreams: Array<{ source: string; status: LicenceStatus; called?: false }>; notices?: string[]; ledger: string;
} | null {
  const ids = ENDPOINT_SOURCES[path];
  if (!ids) return null;
  const used = ids.map((id) => SOURCES.find((x) => x.id === id)!);
  const notices = used.flatMap((s) => (s.status !== "barred" && s.condition?.notice ? [s.condition.notice] : []));
  return {
    endpoint_status: endpointStatus(path),
    upstreams: used.map((s) => (s.status === "barred" && gateOn() ? { source: s.name, status: s.status, called: false as const } : { source: s.name, status: s.status })),
    ...(notices.length ? { notices } : {}),
    ledger: "/sources",
  };
}

/**
 * The licensing an answer carries: its endpoint's status, the attribution notices its sources' terms ask for, the
 * barred sources left uncalled, and the ledger that lists every source. The per-source list stays in /sources.
 * Since 2026-11-28 a 512-token reward model judges each answer, and the node re-serialises keys alphabetically, so
 * the full block (up to ~180 tokens) sat ahead of the scored fields: a sanctions answer's `matched` began near token
 * 520 (2026-11-29). Pure.
 */
export function answerLicensing(path: string): { endpoint_status: LicenceStatus; ledger: string; notices?: string[]; not_called?: string[] } | null {
  const full = licensingFor(path);
  if (!full) return null;
  const skipped = full.upstreams.filter((u) => u.called === false).map((u) => u.source);
  return { endpoint_status: full.endpoint_status, ledger: full.ledger, ...(full.notices ? { notices: full.notices } : {}),
    ...(skipped.length ? { not_called: skipped } : {}) };
}

/** The /sources ledger: every source, and every endpoint with its weakest status. */
export function ledger(): unknown {
  return {
    about: "What each upstream's terms allow a paid miner to do with its data, with the page each verdict was read from.",
    statuses: {
      licensed: "the terms grant it, with no condition we fail",
      conditional: "granted on a condition; `condition.met` says whether our answers meet it",
      unclear: "the terms were read and neither clearly grant nor forbid it",
      barred: gateOn()
        ? "the terms forbid it, so it is never called; an endpoint is barred only when every source it has is"
        : "the terms forbid paid resale; it is still called, because payments are testnet (LICENCE_GATE is off)",
      unread: "not read yet",
    },
    sources: SOURCES,
    endpoints: Object.fromEntries(Object.entries(ENDPOINT_SOURCES).map(([p, ids]) => [p, { status: endpointStatus(p), sources: ids }])),
  };
}

/**
 * Whether `url` may be called. The ledger above records what each source's terms say; it is a record, not a
 * hackathon rule (RULES_SEASON2 sets no data-licence requirement). The owner, 2026-11-07: "I'm not doing their
 * commercial use. It's on testnet currency." So barred sources are called by default, and LICENCE_GATE=on
 * restores the refusals for a mainnet or commercial deployment.
 * Unknown hosts are permitted, because test/sources.test.ts already fails on them.
 */
const gateOn = (): boolean => process.env.LICENCE_GATE === "on";

export function permitted(url: string): boolean {
  if (!gateOn()) return true;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return true;
  }
  const s = SOURCES.find((x) => x.hosts.includes(host));
  return !s || s.status !== "barred";
}

/** The sentence a refused answer gives: which source, and that this is a paid service. */
export function notLicensedReason(url: string): string {
  const s = SOURCES.find((x) => x.hosts.includes(new URL(url).hostname.toLowerCase()));
  return `${s?.name ?? "The source"} does not license its data for resale, and this is a paid service (terms: ${s?.terms ?? "unread"}).`;
}
