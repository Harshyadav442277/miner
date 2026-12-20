import os,re,textwrap,yaml,json,sys
H=os.path.expanduser('~'); R=H+'/tg/track1-miner'
old=yaml.safe_load(open(H+'/yamlgen/old.yaml',encoding='utf8'))
D={}
for f in ('desc1','desc2'):
    g={}; exec(open(f'{H}/yamlgen/{f}.py',encoding='utf8').read(),g); D.update(g['D'])
Q='The question, verbatim.'
P={ # path: {param: (required, type, description)}; replaces the whole list
 '/wallet-balance':[('address',1,'string','EVM address or ENS name, e.g. vitalik.eth.'),('chain',0,'string','ethereum, base, arbitrum, optimism, polygon or bsc, or a chain id. Ethereum when absent.'),('token',0,'string','Token symbol or contract. The native coin when absent.'),('query',0,'string','The question, verbatim. A past block or day is read from it.')],
 '/cross-chain':[('reference',1,'string','What to check: a contract address, a LayerZero transaction hash or GUID, or "block header".'),('chains',1,'string','Two or more chains, e.g. "ethereum,base". Names or chain ids.'),('query',0,'string',Q)],
 '/token-supply':[('token',1,'string','Token contract address or symbol, e.g. USDC.'),('chain',0,'string','ethereum, base, arbitrum, optimism, polygon or bsc. Ethereum when absent.'),('block',0,'string','A past block number. The newest when absent.'),('query',0,'string','The question, verbatim. A day such as 1 January 2025 or two blocks are read from it.')],
 '/cve':[('cve_id',1,'string','The CVE id, e.g. CVE-2024-3094.'),('query',0,'string',Q)],
 '/convert':[('from',1,'string','Currency converted from, e.g. USD.'),('to',1,'string','Currency converted to, e.g. EUR.'),('amount',0,'number','Amount to convert. The rate alone when absent.'),('date',0,'string','A past day, YYYY-MM-DD. The latest rate when absent.'),('query',0,'string',Q)],
 '/gas-price':[('chain',1,'string','Chain name or id, e.g. ethereum, base or 8453. Use ethereum when none is named.'),('query',0,'string','The question, verbatim. A transfer, a swap or several chains are read from it.')],
 '/macro':[('indicator',1,'string','CPI, core CPI, unemployment, policy rate, GDP growth or population.'),('country',0,'string','Country or region by name or ISO code, e.g. US, DE, Japan or euro area.'),('year',0,'string','A past year, e.g. 2023: the annual value is given.'),('query',0,'string',Q)],
 '/sec-filings':[('company',1,'string','Issuer name or ticker, e.g. Tesla or TSLA.'),('period',0,'string','Period to search, e.g. last 12 months or since 2026-09-01.'),('form',0,'string','Form type, e.g. 10-Q, 10-K, 8-K or 4. Read from the question when absent.'),('query',0,'string',Q)],
 '/ip-geolocate':[('ip',1,'string','IPv4 or IPv6 address, e.g. 8.8.8.8.'),('query',0,'string',Q)],
}
DROP={'/fraud-check':('address',),'/token-holders':('address','symbol'),'/research':('topic',),'/web-search':('topic',),'/research-synthesis':('topic',),'/classify':('labels',)}
# Marked required where the intent's own schema requires it: an endpoint with only optional parameters was called with none (GAPS G371).
REQ={'/storm-alert':('location',),'/tx-lookup':('hash',),'/transfer-verify':('hash',),'/token-holders':('token',),'/url-reputation':('url',),'/event-outcome':('event',),'/stock-price':('symbol',),'/financial':('symbol',),'/fraud-check':('subject',),'/sentiment':('text',),'/classify':('text','categories'),'/research-synthesis':('query',),'/news-search':('topic',),'/answer':('query',)}
FIX={('/classify','categories'):'The candidate labels, comma separated, e.g. billing, technical, account.',('/fraud-check','subject'):'What to assess: an address, a URL, the message text, or a paper title.',('/tx-lookup','hash'):'Transaction hash, 0x followed by 64 hex characters, or a contract or account address.',('/storm-alert','location'):'Place name, or "lat,lon".',('/token-holders','token'):'Token contract address, or symbol such as USDC.',('/financial','symbol'):'Ticker, coin, company name or token contract, e.g. AAPL, Solana or Apple.',('/weather-forecast','location'):'Place name, or "lat,lon".',('/weather-forecast','days'):'Forecast span in days, 1 to 7, e.g. 3.',('/translate','source_language'):'The source language, when stated. Read from script or common English words when absent.'}
def wrap(t,ind,w=100):
    return '\n'.join(' '*ind+l for l in textwrap.wrap(' '.join(t.split()),w-ind,break_long_words=False,break_on_hyphens=False))
def params(e):
    out=[]
    if e['path'] in P: L=P[e['path']]
    else:
        L=[]
        for kind,q in (e['params']['query']).items():
            for x in q:
                if x['name'] in DROP.get(e['path'],()): continue
                L.append((x['name'],1 if kind=='required' or x['name'] in REQ.get(e['path'],()) else 0,x['type'],' '.join(x['description'].split())))
    out.append('    params:\n      query:')
    for k,flag in (('required',1),('optional',0)):
        S=[x for x in L if x[1]==flag]
        if not S: continue
        out.append(f'        {k}:')
        for n,_,t,d in S:
            d=FIX.get((e['path'],n),d)
            if n=='query' and e['path'] not in P: d=Q
            out.append(f'          - name: {n}\n            type: {t}\n            intents: ["*"]\n            description: {json.dumps(d,ensure_ascii=False)}')
    return '\n'.join(out)
frag=[]; sup=[]; maps=[]
for n in ('hashprice','swap-route','vuln-triage','email-security'):
    t=open(f'{H}/yamlgen/frag/{n}.yaml',encoding='utf8').read()
    a,b=t.split('# semantics.supported_intents:\n'); b,c=b.split('# intent_mapping:\n')
    frag.append(a.split('# endpoints:\n')[1].strip('\n')); sup.append(b.strip().split('- ')[1]); maps.append(c.rstrip('\n'))
TOP='''Sourced answers for agents and apps across 48 intents. Each answer opens with one sentence that answers the question, gives the values as fields, names its source and says when it was read; an outage is reported as unknown, never as a value. On-chain: state compared across chains, transactions confirmed on two nodes, balances and token supply at a stated block where public archive nodes serve it, the best swap route after gas, gas, holders, Bitcoin hashprice. Compliance: sanctions screening (OFAC, UN, UK, EU), company registers (GLEIF, SEC), SEC filings with their own figures. Security: TLS certificates, URL checks along up to five redirects, DNS and email protection, CVEs, vulnerability triage by CISA's deadlines, package advisories. Markets and economy: coins, shares, exchange rates, official statistics. Research: papers, clinical trials, news, web search, fact checks and cited answers. Also weather, storm risk, IP location, event outcomes, translation, extraction, sentiment, classification, chat, writing and code review. Prices, records and on-chain values are read or computed. An open-weight language model, on Groq or Cloudflare, writes chat, translation, reviews, requested text and one-line briefs, phrases cited answers, chooses some labels and, where no source answers, answers from general knowledge and says so.'''
o=[]
o.append('version: "1"\nkind: miner\nid: 4433\nslug: livecert\nprotocol: generic\nname: LiveCert — Sourced Answers for Agents\ndescription: >-\n'+wrap(TOP,2)+'\nbase_url: https://miner-wine.vercel.app\n\nendpoints:')
for e in old['endpoints']:
    o.append(f"  - path: {e['path']}\n    external_path: {e['external_path']}\n    method: {e['method']}\n    intents: [{', '.join(e['intents'])}]\n    description: >-\n{wrap(D[e['path']],6)}\n{params(e)}\n")
o.append('\n\n'.join(frag)+'\n')
S=old['semantics']['supported_intents']+sup
o.append('semantics:\n  signal_mapping:\n    label_field: verdict\n    confidence_field: confidence\n    reason_field: reason\n  supported_intents:\n'+'\n'.join('    - '+i for i in S)+'\n')
o.append('''# Where each scored field of an intent's response sits in our answer, and which of our parameters each of the
# intent's own request names fills (anjoman.ai/docs/miners/yaml-config; intent schemas read 2026-12-25).
intent_mapping:''')
m=old['intent_mapping']
m['WALLET_BALANCE_CHECK_GENERAL']['input']['token']={'from':'token'}
m['CROSS_CHAIN_STATE_VERIFY_GENERAL']={'endpoint':'/cross-chain','input':{'reference':{'from':'reference'},'chains':{'from':'chains'}},'output':{'consistent':{'path':'consistent'}}}
m['IP_GEOLOCATION_GENERAL']={'endpoint':'/ip-geolocate','input':{'ip':{'from':'ip'}},'output':{'latitude':{'path':'latitude'}}}
LIVE={l.split(': ')[0]:l.split(': ')[1].split() for l in open(H+'/yamlgen/live.txt').read().strip().split('\n')}
ADDED=json.load(open(H+'/yamlgen/added.json'))
SCHEMA={l.split('|')[0]:[f.split(',')[0] for f in l.split('|')[1].split(';') if f] for l in open(H+'/yamlgen/fields.txt').read().strip().split('\n')}
m['CVE_LOOKUP_CVSS'].pop('input')
for i,inp in (('TEXT_CLASSIFICATION_GENERAL',('/classify',{'text':'text','categories':'categories'})),('NEWS_HEADLINES_GENERAL',('/headlines',{'topic':'topic'}))):
    m[i]={'endpoint':inp[0],'input':{a:{'from':b} for a,b in inp[1].items()},'output':{}}
m['NEWS_SEARCH_GENERAL']['input']={'topic':{'from':'query'},'query':{'from':'query'}}
for k,v in m.items():
    v['output']={a:b for a,b in v['output'].items() if a in SCHEMA[k]}
    for n in SCHEMA[k]:
        if n in LIVE.get(k,[]) or n in ADDED.get(k,[]): v['output'].setdefault(n,{'path':n})
    print('unmapped',k,[n for n in SCHEMA[k] if n not in v['output']]) if any(n not in v['output'] for n in SCHEMA[k]) else None
for k,v in m.items():
    o.append(f"  {k}:\n    endpoint: {v['endpoint']}")
    if v.get('input'): o.append('    input:\n'+'\n'.join(f"      {a}: {{ from: {b['from']} }}" for a,b in v['input'].items()))
    o.append('    output:\n'+'\n'.join(f"      {a}: {{ path: {b['path']} }}" for a,b in v['output'].items()))
maps[0]+='\n      block_height: { path: block_height }\n      hashrate_eh_s: { path: hashrate_eh_s }\n      hashprice_usd_per_ph_day: { path: hashprice_usd_per_ph_day }'
o+=maps
o.append('''
input_schema:
  type: object
  properties:
    query:
      type: string
      description: The question, verbatim. It carries detail the other parameters cannot, such as a past date or a comparison.
''')
F={}
T={'bool':'boolean','number':'number','integer':'integer','list':'array','string':'string','enum':'string','date':'string'}
for l in open(H+'/yamlgen/fields.txt',encoding='utf8').read().strip().split('\n'):
    i,fs=l.split('|')
    for f in filter(None,fs.split(';')):
        n,t,s,p=f.split(','); F.setdefault(n,set()).add(T[t])
F['amount_out']={'number','string'}
base=['answer','verdict','confidence','reason','checked_at','error']
o.append('output_schema:\n  type: object\n  properties:\n    answer: { type: string }\n    verdict: { type: [string, "null"] }\n    confidence: { type: [number, "null"] }\n    reason: { type: [string, "null"] }\n    checked_at: { type: string }\n    error: { type: string }')
for n in sorted(F):
    if n in base: continue
    ty=sorted(F[n]); o.append(f'    {n}: {{ type: [{", ".join(ty)}, "null"] }}')
o.append('''
docs:
  website: https://miner-wine.vercel.app
  documentation: https://miner-wine.vercel.app/openapi.json
  repository: https://github.com/Harshyadav442277/miner

auth:
  type: none

rate_limit_per_sec: 20
cache_ttl_sec: 60
circuit_threshold: 5
circuit_cooldown_seconds: 30
''')
s='\n'.join(o); s=re.sub(r'\n{3,}','\n\n',s).rstrip('\n')+'\n'
open(R+'/miner.yaml','w',encoding='utf8',newline='\n').write(s)
d=yaml.safe_load(s); print(len(s.encode()),len(d['endpoints']),len(d['semantics']['supported_intents']),len(d['intent_mapping']),len(d['output_schema']['properties']))
