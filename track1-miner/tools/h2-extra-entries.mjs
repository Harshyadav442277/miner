/**
 * The owner asked (2026-12-07) to enter every evaluator we made. One entry per intent, each stating its node result.
 * Node results are from GET /api/wasm, held-out counts from tg-eval/mc/train/logs, both read 2026-12-07.
 */
import { readFileSync } from "node:fs";

const RAW = "https://raw.githubusercontent.com/Harshyadav442277/telegraph-factscore";
const matrix = JSON.parse(readFileSync(new URL("../docs/evidence/missions-2026-10-31/matrix.json", import.meta.url), "utf8"));
const missionList = Array.isArray(matrix.missions) ? matrix.missions : Object.values(matrix.missions);
const missionsFor = (family) => missionList.filter((m) => JSON.stringify(m).includes(family)).map((m) => m.slug ?? m.mission);

// reg, family, mission to use when no published example buys the intent, file, status, version, baseline
const ADAPTERS = [
  ["210", "CONTRACT_OBLIGATION_AUDIT", null, `${RAW}/4298d6d3705969675e0214a960855a3cc00dd3c8/season2/adapter/CONTRACT_OBLIGATION_AUDIT/v1/CONTRACT_OBLIGATION_AUDIT.safetensors`,
    "Was champion; superseded when the foundation changed", "LoRA adapter for the node's earlier ModernBERT foundation (0a49b325...). It does not load on the current one.",
    "Node: promoted as first Canonical at 82.76% on 29 hidden pairs (floor 70%). No baseline comparison of ours is recorded for this file. A later retrain, registration 345, scored 375/400 on our held-out pairs against 261/400 for the generic judge, but won only 37.93% on the node and was rejected."],
  ["344", "CODE_REVIEW", null, `${RAW}/d57e9189721a6e09e2b68a4d88a1b3a83aba11dc/season2/minicheck/CODE_REVIEW/v1b/CODE_REVIEW.safetensors`,
    "Rejected by the node", "LoRA adapter on lytang/MiniCheck-DeBERTa-v3-Large.",
    "Node: rejected, 6 of 15 public pairs (40%, floor 70%). Our held-out pairs: 395/400 against 233/400 for the generic judge and 241/400 for the foundation alone. The two disagree, so our pairs did not represent the node's."],
  ["347", "QUESTION_ANSWERING", null, `${RAW}/d57e9189721a6e09e2b68a4d88a1b3a83aba11dc/season2/minicheck/QUESTION_ANSWERING/v2b/QUESTION_ANSWERING.safetensors`,
    "Rejected by the node", "LoRA adapter on lytang/MiniCheck-DeBERTa-v3-Large.",
    "Node: rejected, 9 of 15 public pairs (60%, floor 70%). Our held-out pairs: 342/400 against 275/400 generic and 241/400 foundation alone."],
  ["314", "INVOICE_LEDGER_RECONCILE", "consumer-automation", null,
    "Rejected by the node", "LoRA adapter on lytang/MiniCheck-DeBERTa-v3-Large.",
    "Node: rejected, 9 of 15 public pairs (60%, floor 70%). Our held-out pairs: 361/400 against 279/400 generic and 268/400 foundation alone."],
  ["331", "CUSTOMER_TICKET_RESOLUTION", "consumer-automation", `${RAW}/f28c48c163ed7d8fcbb154d33fa4d7738e624382/season2/minicheck/CUSTOMER_TICKET_RESOLUTION/v1/CUSTOMER_TICKET_RESOLUTION.safetensors`,
    "Never evaluated by the node (our runnable URL went down); deregistered", "LoRA adapter on lytang/MiniCheck-DeBERTa-v3-Large.",
    "No node result. Our held-out pairs: 393/400 against 149/400 generic and 184/400 foundation alone. Sibling adapters with similar local scores failed the node's checks, so treat these figures with caution."],
  ["218", "CONTENT_MODERATION", null, `${RAW}/a45ab6c49cbe1834917dc573468bb45e3867e6ed/season2/adapter/CONTENT_MODERATION/v2/CONTENT_MODERATION.safetensors`,
    "Rejected by the node", "LoRA adapter for the node's earlier foundation.",
    "Node: rejected, 5 of 15 public pairs (33%, floor 70%). No gain is claimed."],
  ["221", "EMAIL_SECURITY", "personal-agent", `${RAW}/03693028a0f09b5bf0b0203fdecd46035aa2b7b9/season2/adapter/EMAIL_SECURITY/v1b/EMAIL_SECURITY.safetensors`,
    "Rejected by the node", "LoRA adapter for the node's earlier foundation.",
    "Node: rejected, 8 of 15 public pairs (53%, floor 70%). No gain is claimed."],
  ["1015", "SANCTIONS_SCREENING_MATCH", null, `${RAW}/e5941ec3475916fe3d4b63ad4e74a34748a8bdc1/season2/minicheck-ref/SANCTIONS_SCREENING_MATCH/n2/SANCTIONS_SCREENING_MATCH.safetensors`,
    "Never evaluated by the node (our runnable URL went down)", "LoRA adapter on the node's current foundation (ec915083...).",
    "No node result. On 15 public pairs: 13 against 11 for the foundation alone. On an independent listed-or-not set it scores about 50%, no better than chance: it checks answer structure and has no knowledge of the lists."],
];

const COMPARATORS = [["139", "SSL_VERIFICATION", "web3-defi"], ["140", "STOCK_PRICE", "asset-management"], ["141", "CURRENCY_EXCHANGE", "stablecoin"],
  ["142", "WEATHER_CHECK", "resources-and-agriculture"], ["143", "CRYPTO_PRICE", "web3-defi"], ["144", "FX_NOW", "stablecoin"]];

export function extraEntries(showcase) {
  const entry = (reg, family, fallback, file, summary, howToRun, version, baseline, repo) => {
    const found = missionsFor(family);
    const note = found.length ? "" : "\nNo published mission example buys this intent; the mission chosen is the closest fit because the form requires one.";
    return {
      id: `wasm-${reg}`, track: "WASM", item: reg, path: "/hackathon/signed/submissions",
      body: {
        projectName: `LiveCert Evaluators: ${family} (registration ${reg})`, githubUrl: repo, accessUrl: file,
        missions: found.length ? found : [fallback], howToRun, publicSummary: summary,
        evidence: `GET https://devnode.telegraphprotocol.com/api/wasm -> ${family} registration ${reg}.\nAuthor wallet also runs the miner LiveCert.\nGitHub user that starred the bounties repository: Harshyadav442277.${note}\n${showcase}`,
        details: { intent: family, version, baseline },
      },
    };
  };
  const repo = "https://github.com/Harshyadav442277/telegraph-factscore";
  return [
    ...ADAPTERS.map(([reg, family, fallback, file, status, version, baseline]) => entry(reg, family, fallback,
      file ?? `${RAW}/605332925335259ff22d4f5bf41c4e2456af6162/season2/minicheck/${family}/v1/${family}.safetensors`,
      `A ${family} evaluator adapter. Status: ${status}. Published with its result so other builders can see what did and did not transfer.`,
      "Download the reviewer-link file and load it on the foundation named under version with Telegraph's reference executor; score a (task, answer) pair. Testnet; no cost locally. Our registered runnable URL no longer answers.",
      version, baseline, repo)),
    ...COMPARATORS.map(([reg, family, fallback]) => entry(reg, family, fallback,
      `https://raw.githubusercontent.com/Harshyadav442277/miner/e834c7cad15e52dfd8b195cedacc921b6dcbeb25/track2/comparator/dist-v2/${family}.wasm`,
      `The deterministic comparator for ${family}: a small no_std Rust module that reproduces the network's reference scoring rule. One shared source serves six intents.`,
      "cargo build --release --target wasm32-unknown-unknown, then cd track2/comparator/verify && go run . <module.wasm>, which compares every case with the network's ReferenceScore.",
      "WASM comparator, registered 2026-11-19. Replaced when the node's foundation changed.",
      "Node eval_score 1. The network fixes the scoring rule, so the claim is exact reproduction, not an improvement over a baseline.",
      "https://github.com/Harshyadav442277/miner")),
  ];
}
