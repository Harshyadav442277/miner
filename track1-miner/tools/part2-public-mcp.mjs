// Copy into a temporary npm project with the versions in docs/PART2_RESULTS.md.
// Only public discovery tools, with an empty home and zero spending limits.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const client = new Client({name:"livecert-public-review",version:"1.0.0"});
const transport = new StdioClientTransport({
  command:process.execPath,args:["node_modules/@telegraphprotocol/telegraph-protocol-mcp/dist/index.js"],
  env:{TELEGRAPH_HOME:mkdtempSync(join(tmpdir(),"lc-empty-")),TELEGRAPH_MAX_BUDGET_USDC:"0",
    TELEGRAPH_DAILY_LIMIT_USD:"0",TELEGRAPH_MAX_ASK_USD:"0"}
});
await client.connect(transport);
try {
 for(const intent of ["SANCTIONS_SCREENING_MATCH_GENERAL","ONCHAIN_METRIC_VERIFY_GENERAL","REGULATORY_FILING_MONITOR_GENERAL","WEATHER_FORECAST_VERIFY_GENERAL"]){
   const args={intent,limit:100};
   const r=await client.callTool({name:"telegraph_find_miners",arguments:args});
   if(r.isError)throw Error(r.content[0].text);
   const {miners,count}=JSON.parse(r.content[0].text);
   const rows=miners.filter((x,i)=>i===0||String(x.id)==="6347").map(({id,slug,rank,score,status})=>({id,slug,rank,score,status}));
   console.log(JSON.stringify({utc:new Date().toISOString(),args,count,rows}));
 }
} finally {await client.close()}
