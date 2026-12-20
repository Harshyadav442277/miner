"""Public, read-only technical-review evidence. No credentials or wallet actions."""
import concurrent.futures
import datetime
import json
import subprocess
import time
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent
NODE = "https://devnode.telegraphprotocol.com"
WALLET = "0xdad201ef02f5c1fbb8f9e931ae9b7c1bf493a39e"


def get(url):
    started = time.monotonic()
    try:
        r = subprocess.run(["curl.exe", "-4", "--fail", "--silent", "--show-error", "--max-time", "25", url],
                           capture_output=True, timeout=30, check=True)
        body = json.loads(r.stdout)
        return {"url": url, "elapsed_ms": round((time.monotonic() - started) * 1000), "body": body}
    except Exception as e:
        return {"url": url, "error": str(e)}


def main():
    requests = {
        "registration": NODE + "/api/miners/5152",
        "catalog": NODE + "/api/miners",
        "evaluators": NODE + f"/engine/validator/v1/addresses/{WALLET}/wasm",
        "url_scan_champion": NODE + "/api/wasm?intent=URL_SCAN",
        "security_review_champion": NODE + "/api/wasm?intent=SECURITY_REVIEW",
    }
    probes = {
        "sanctions": ("/sanctions-screen", "Screen Sberbank against sanctions lists"),
        "web_office": ("/web-search", "Who is the current Secretary-General of the United Nations?"),
        "event": ("/event-outcome", "Who won the 2022 FIFA World Cup?"),
        "storm": ("/storm-alert", "Is there a storm risk in Chennai in the next 48 hours?"),
        "forecast": ("/weather-forecast", "What is the forecast for London tomorrow?"),
        "sentiment": ("/sentiment", "Classify the sentiment: I absolutely love this product."),
    }
    requests.update({name: "https://miner-wine.vercel.app" + path + "?query=" + urllib.parse.quote(q)
                     for name, (path, q) in probes.items()})
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        futures = {pool.submit(get, url): name for name, url in requests.items()}
        captures = {}
        for f in concurrent.futures.as_completed(futures):
            captures[futures[f]] = f.result()
            print("Captured", futures[f], flush=True)
    catalog = captures["catalog"].get("body", [])
    if isinstance(catalog, list):
        mine = [m for m in catalog if m.get("wallet_address", "").lower() == WALLET and m.get("slug") == "livecert"]
        captures["catalog"]["body"] = [{k: m.get(k) for k in
            ("id", "slug", "wallet_address", "activation_status", "yaml_url", "last_scored_epoch", "last_scored_at", "scores")}
            for m in mine]
    snapshot = {"fetched_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(), "captures": captures}
    (OUT / "public-snapshot.json").write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
    for name, item in captures.items():
        body = item.get("body", {})
        if name in probes:
            print(json.dumps({"name": name, "ms": item.get("elapsed_ms"), "error": item.get("error"),
                              "answer": body.get("answer"), "verdict": body.get("verdict"),
                              "sources": body.get("sources"), "winner": body.get("winner"),
                              "peak_gust_kmh": body.get("peak_gust_kmh"),
                              "precipitation_probability_pct": body.get("precipitation_probability_pct"),
                              "receipt": body.get("receipt")}, ensure_ascii=True))
        elif name.endswith("champion"):
            print(name, json.dumps({k: v.get("champion") for k, v in body.get("intents", {}).items()}))
    print("Saved", OUT / "public-snapshot.json")


if __name__ == "__main__":
    main()
