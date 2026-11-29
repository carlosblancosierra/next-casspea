"""A stand-in for the API that applies production's real CORS rules.

Used by the "Add to cart" pull request check: the branch's build runs on
localhost and calls this instead of the API.

  python3 scripts/smoke/production_cors_proxy.py <port> <log file>

Every CORS preflight (OPTIONS) is sent to the production API, and its exact
answer comes back; only the allowed origin is rewritten to the local site's.
So a build that sends a header production does not allow is blocked here
exactly as it would be on www.casspea.co.uk. Public read-only GETs (products,
flavours) also come from production, so the pages render with real data.
Writes and session-specific GETs never reach production: they are answered
here, so a check run changes nothing there.
"""
import json, os, sys, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

UP = 'https://api.casspea.co.uk'
PORT = int(sys.argv[1])
LOG = sys.argv[2]
SAFE_GET = ('/api/products', '/api/flavours', '/api/allergens', '/api/orders/daily-units-sold')
EMPTY_CART = {"id": 1, "items": [], "discount": None, "gift_message": None, "shipping_date": None,
              "pickup_date": None, "pickup_time": None, "base_total": "0.00", "discounted_total": "0.00",
              "total_savings": "0.00", "is_discount_valid": False, "is_client_order": False}

def log(line):
    with open(LOG, 'a') as f:
        f.write(line + '\n')

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def _send(self, status, body=b'', ctype='application/json'):
        self.send_response(status)
        origin = self.headers.get('Origin')
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Credentials', 'true')
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        asked = self.headers.get('Access-Control-Request-Headers', '')
        req = urllib.request.Request(UP + self.path, method='OPTIONS', headers={
            'Origin': 'https://www.casspea.co.uk',
            'Access-Control-Request-Method': self.headers.get('Access-Control-Request-Method', ''),
            'Access-Control-Request-Headers': asked,
            'User-Agent': 'casspea-add-to-cart-check',
        })
        try:
            r = urllib.request.urlopen(req, timeout=30); status, hdrs = r.status, r.headers
        except urllib.error.HTTPError as e:
            status, hdrs = e.code, e.headers
        allowed = hdrs.get('Access-Control-Allow-Headers', '')
        log(f'PREFLIGHT {self.headers.get("Access-Control-Request-Method")} {self.path} | browser asks: {asked} | production allows: {allowed}')
        self.send_response(status)
        for k in ('Access-Control-Allow-Headers', 'Access-Control-Allow-Methods', 'Access-Control-Allow-Credentials', 'Vary'):
            if hdrs.get(k):
                self.send_header(k, hdrs[k])
        if hdrs.get('Access-Control-Allow-Origin') and self.headers.get('Origin'):
            self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        if not self.path.startswith(SAFE_GET):
            log(f'GET {self.path} answered locally')
            return self._send(200, json.dumps(EMPTY_CART if self.path.startswith('/api/carts') else []).encode())
        req = urllib.request.Request(UP + self.path, headers={
            'Origin': 'https://www.casspea.co.uk', 'Accept': 'application/json',
            'Accept-Encoding': 'identity', 'User-Agent': 'casspea-add-to-cart-check'})
        try:
            r = urllib.request.urlopen(req, timeout=30); status, body, ctype = r.status, r.read(), r.headers.get('Content-Type', 'application/json')
        except urllib.error.HTTPError as e:
            status, body, ctype = e.code, e.read(), e.headers.get('Content-Type', 'application/json')
        self._send(status, body, ctype)

    def _write(self):
        n = int(self.headers.get('Content-Length') or 0)
        body = self.rfile.read(n).decode(errors='replace')
        log(f'{self.command} {self.path} REACHED THE API (answered locally) body={body[:120]} sentry-trace={self.headers.get("sentry-trace") is not None}')
        self._send(201 if self.command == 'POST' else 200, json.dumps(EMPTY_CART).encode())

    do_POST = do_PUT = do_PATCH = do_DELETE = _write

os.makedirs(os.path.dirname(LOG) or '.', exist_ok=True)
ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
