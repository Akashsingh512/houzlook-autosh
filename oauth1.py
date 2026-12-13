"""
Tiny OAuth 1.0a (HMAC-SHA1) signer, used for Tumblr and Flickr.
Shared by poster.py (GitHub Actions) and app.py (the dashboard sign-in).
"""
import base64, hashlib, hmac, secrets, time
from urllib.parse import parse_qsl, quote, urlsplit


def _q(s):
    return quote(str(s), safe="~-._")


def header(method, url, consumer_key, consumer_secret, token="", token_secret="", params=None, extra=None):
    """Return the Authorization header value.
    params: form or query values that are part of the signature (not file uploads).
    extra:  oauth_* values such as oauth_callback or oauth_verifier."""
    oauth = {"oauth_consumer_key": consumer_key, "oauth_nonce": secrets.token_hex(16),
             "oauth_signature_method": "HMAC-SHA1", "oauth_timestamp": str(int(time.time())), "oauth_version": "1.0"}
    if token:
        oauth["oauth_token"] = token
    oauth.update(extra or {})
    parts = urlsplit(url)
    base_url = f"{parts.scheme}://{parts.netloc}{parts.path}"
    pairs = list(parse_qsl(parts.query)) + list((params or {}).items()) + list(oauth.items())
    norm = "&".join(f"{k}={v}" for k, v in sorted((_q(k), _q(v)) for k, v in pairs))
    base = "&".join([method.upper(), _q(base_url), _q(norm)])
    key = f"{_q(consumer_secret)}&{_q(token_secret)}"
    oauth["oauth_signature"] = base64.b64encode(hmac.new(key.encode(), base.encode(), hashlib.sha1).digest()).decode()
    return "OAuth " + ", ".join(f'{_q(k)}="{_q(v)}"' for k, v in sorted(oauth.items()))
