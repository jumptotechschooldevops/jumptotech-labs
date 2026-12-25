"""Opt-in HTTPS check of official documentation. Does not send credentials."""
import concurrent.futures
import json
import re
import subprocess
from urllib.parse import urlsplit

from inspect_history import C, h


def probe(url):
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.netloc != "developer.hashicorp.com":
        raise ValueError(url)
    result = subprocess.run(
        ["curl", "-q", "--proto", "=https", "-sL", "--max-time", "18",
         "-o", "/dev/null", "-w", "%{http_code}", url],
        capture_output=True, text=True)
    return url, result.stdout if result.returncode == 0 else "000"


if __name__ == "__main__":
    urls = sorted(set(re.findall(r'https://developer\.hashicorp\.com/[^"\s]+', json.dumps(h))))
    urls += ["https://developer.hashicorp.com/terraform/" + path
             for path in (C / "sources.txt").read_text().splitlines()]
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        results = dict(pool.map(probe, urls))
    if "000" in results.values():
        raise SystemExit("Incomplete network check. Previous snapshot preserved.")
    (C / "review/links.json").write_text(json.dumps(results, indent=2))
    print(len(results), [k for k, v in results.items() if v != "200"])
