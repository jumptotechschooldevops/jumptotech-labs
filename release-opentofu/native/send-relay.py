#!/usr/bin/env python3
"""Send one already encrypted native envelope. Only GitHub OIDC authorizes PUTs."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

CHUNK = 8 * 1024 * 1024
AUDIENCE = "jtt-opentofu-pr230-native-transfer"
RELAY = re.compile(r"https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.z1)?\.trycloudflare\.com")


def validate_relay(relay):
    if not RELAY.fullmatch(relay):
        raise ValueError("Invalid HTTPS Quick Tunnel origin")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def oidc(opener):
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or not parts.hostname.endswith(".actions.githubusercontent.com"):
        raise ValueError("Unexpected GitHub token issuer endpoint")
    params = urlencode({"audience": AUDIENCE})
    request = Request(url + ("&" if parts.query else "?") + params, headers={
        "Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"],
    })
    with opener.open(request, timeout=15) as response:
        token = json.loads(response.read(16384))["value"]
    if not isinstance(token, str) or len(token) > 9993:
        raise ValueError("Invalid GitHub token response")
    return token


def send(relay, slot, envelope):
    validate_relay(relay)
    if slot not in {"A", "B"} or not envelope.is_file() or envelope.is_symlink():
        raise ValueError("Invalid slot or encrypted envelope")
    size = envelope.stat().st_size
    if not 0 < size <= 240000000:
        raise ValueError("Encrypted envelope exceeds its approved size")
    opener = build_opener(NoRedirect())
    with envelope.open("rb") as data:
        digest = hashlib.file_digest(data, "sha256").hexdigest()
        data.seek(0)
        while chunk := data.read(CHUNK):
            end = data.tell()
            for attempt in range(4):
                try:
                    request = Request(f"{relay}/native/{slot}", method="PUT", data=chunk, headers={
                        "Authorization": "Bearer " + oidc(opener),
                        "Content-Type": "application/octet-stream",
                        "X-Envelope-Size": str(size),
                        "X-Envelope-Offset": str(end - len(chunk)),
                        "X-Envelope-SHA256": digest,
                    })
                    with opener.open(request, timeout=90) as response:
                        if json.loads(response.read(4096)).get("next") != end:
                            raise ValueError("Unexpected relay acknowledgement")
                    break
                except (HTTPError, URLError, TimeoutError) as error:
                    if attempt == 3 or (isinstance(error, HTTPError) and error.code not in {429, 500, 502, 503, 504}):
                        raise
                    time.sleep(2 ** attempt)
    print(f"Accepted encrypted envelope {slot}: {size} bytes, SHA-256 {digest}")


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--validate-url":
            validate_relay(sys.argv[2])
        elif len(sys.argv) == 4:
            send(sys.argv[2], sys.argv[1], Path(sys.argv[3]))
        else:
            raise ValueError("usage: send-relay.py --validate-url RELAY_URL | SLOT RELAY_URL ENCRYPTED_ENVELOPE")
    except (ValueError, KeyError, OSError) as error:
        # Do not print tokens, response bodies, or request URLs.
        detail = f"HTTP {error.code}" if isinstance(error, HTTPError) else type(error).__name__
        raise SystemExit(f"Native relay transfer failed: {detail}") from None
