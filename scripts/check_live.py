"""Check a deployed Keyscope. Uses no keys and calls no AI provider.

python3 scripts/check_live.py https://your-site.onrender.com
"""

import json
import re
import sys
import urllib.error
import urllib.request

URL = sys.argv[1].rstrip("/") if len(sys.argv) == 2 else ""
if not re.fullmatch(r"https://[a-z0-9.-]+|http://(127\.0\.0\.1|localhost):\d+", URL):
    sys.exit("Give one address, such as https://your-site.onrender.com")

failed = False


def get(
    path: str, method: str = "GET", timeout: float = 20, **headers: str
) -> tuple[int, dict[str, str], str]:
    sent = {"User-Agent": "keyscope-check"} | {
        name.replace("_", "-"): value for name, value in headers.items()
    }
    request = urllib.request.Request(  # noqa: S310
        URL + path, headers=sent, method=method, data=b"" if method == "POST" else None
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as reply:  # noqa: S310
            status, found, body = reply.status, reply.headers, reply.read()
    except urllib.error.HTTPError as error:
        status, found, body = error.code, error.headers, error.read()
    lower = {name.lower(): value for name, value in found.items()}
    return status, lower, body.decode("utf-8", "replace")


def check(name: str, good: bool, hint: str = "") -> None:
    global failed
    failed = failed or not good
    print(("PASS  " if good else "FAIL  ") + name + (f"  ->  {hint}" if hint and not good else ""))


status, _, body = get("/health", timeout=150)  # A sleeping server needs about a minute.
check("server is up", status == 200 and '"ok"' in body, f"status {status}")

status, headers, body = get("/")
check("website opens", status == 200 and "Keyscope" in body, f"status {status}")
check("content policy is on", "default-src 'none'" in headers.get("content-security-policy", ""))
check("production mode is on", "strict-transport-security" in headers, "set APP_ENV=production")
check("API docs are hidden", get("/docs")[0] == 404, "set APP_ENV=production")

status, headers, body = get("/api/v1/access", "POST", Origin="https://other.example")
check("other websites cannot use the API", "access-control-allow-origin" not in headers)
try:
    code = json.loads(body)["error"]["code"]
except (ValueError, KeyError, TypeError):
    code = f"status {status}"
check(
    "judge is set up and asks for the code",
    code == "access_denied",
    f"{code}: set NVIDIA_API_KEY and ACCESS_CODE",
)

# Last, because it uses up this computer's limit for a minute.
names = ("cf-connecting-ip", "true-client-ip", "x-forwarded-for")
limited = any(
    get("/api/v1/none", **{name: f"203.0.113.{turn}" for name in names})[0] == 429
    for turn in range(75)
)
check("a made-up address does not avoid the limits", limited, "clear TRUSTED_IP_HEADER in Render")
sys.exit(1 if failed else 0)
