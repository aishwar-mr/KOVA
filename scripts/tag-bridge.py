"""Local helper for the dashboard's "Locate real tag" button. Runs only on the Mac that holds the Google keys.

  ~/kova-tracker/venv/bin/python scripts/tag-bridge.py [tracker-id-prefix]     (npm run dev starts it for you)

It listens on 127.0.0.1 only, answers only the KOVA pages (Origin and Host are checked), and asks Google
Find Hub for the tag's latest report through GoogleFindMyTools. The ID defaults to ~/kova-tracker/tag-id. The keys never leave this Mac. `--selftest` checks the output parser.
"""
import json, os, re, subprocess, sys, time
from http.server import BaseHTTPRequestHandler, HTTPServer

TOOLS = os.path.expanduser(os.environ.get('KOVA_TOOLS', '~/kova-tracker/GoogleFindMyTools'))
PORT = 8765
ORIGINS = {'https://aishwar-mr.github.io', 'http://localhost:5173', 'http://localhost:4173'}
HOSTS = {f'127.0.0.1:{PORT}', f'localhost:{PORT}'}  # refuses DNS rebinding


def newest(output):
    """The newest position in GoogleFindMyTools' printed report, or None."""
    found = []
    for block in output.split('-' * 40):
        m = {k: re.search(rf'^{k}: (.+)$', block, re.M) for k in ('Latitude', 'Longitude', 'Time')}
        if all(m.values()):
            at = int(time.mktime(time.strptime(m['Time'][1].strip(), '%Y-%m-%d %H:%M:%S')) * 1000)
            lat, lng = float(m['Latitude'][1]), float(m['Longitude'][1])
            found.append({'lat': lat, 'lng': lng, 'at': at, 'link': f'https://www.google.com/maps/search/?api=1&query={lat},{lng}'})
    return max(found, key=lambda r: r['at'], default=None)


def fetch(prefix):
    """Child process: the tool waits forever for Google's push, so it runs where it can be killed."""
    sys.path.insert(0, TOOLS)
    from NovaApi.ListDevices.nbe_list_devices import request_device_list, refresh_custom_trackers
    from NovaApi.ExecuteAction.LocateTracker.location_request import get_location_data_for_device
    from ProtoDecoders.decoder import parse_device_list_protobuf, get_canonic_ids
    devices = parse_device_list_protobuf(request_device_list())
    refresh_custom_trackers(devices)  # re-uploads the tag's rotating IDs, otherwise needed every few days
    match = [(n, i) for n, i in get_canonic_ids(devices) if i.startswith(prefix)]
    if len(match) != 1:
        sys.exit(f'{len(match)} trackers start with that ID')
    get_location_data_for_device(match[0][1], match[0][0])
    sys.stdout.flush()
    os._exit(0)  # the listener thread would keep the process alive


def locate(prefix):
    try:
        run = subprocess.run([sys.executable, __file__, '--fetch', prefix], capture_output=True, text=True, timeout=90, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        return 504, {'error': 'Google did not answer in 90 seconds.'}
    report = newest(run.stdout)
    if report:
        return 200, report
    if run.returncode:
        print(run.stderr[-2000:], file=sys.stderr)
        return 502, {'error': 'The tracker tool failed. See the helper window.'}
    return 404, {'error': 'No position yet. Keep the tag powered near an Android phone.'}


def serve(prefix):
    class Handler(BaseHTTPRequestHandler):
        def answer(self, status, body=None):
            self.send_response(status)
            if self.headers.get('Origin') in ORIGINS:
                self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
                self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            if body:
                self.wfile.write(json.dumps(body).encode())

        def allowed(self):
            return self.headers.get('Host') in HOSTS and self.headers.get('Origin') in ORIGINS

        def do_OPTIONS(self):
            self.answer(204 if self.allowed() else 403)

        def do_POST(self):
            if not self.allowed() or self.path != '/locate':
                return self.answer(403, {'error': 'Not allowed'})
            self.answer(*locate(prefix))

    try:
        server = HTTPServer(('127.0.0.1', PORT), Handler)
    except OSError:
        sys.exit(f'Port {PORT} is busy: a tag helper is probably already running.')
    print(f'KOVA tag helper ready on 127.0.0.1:{PORT}', flush=True)
    server.serve_forever()


def selftest():
    bar = '-' * 40
    block = lambda lat, t: f'Latitude: {lat}\nLongitude: 72.5\nTime: {t}\n{bar}\n'
    r = newest(f'{bar}\nSemantic Location: Home\nTime: 2026-12-09 10:00:00\n{bar}\n' + block(18.1, '2026-12-08 22:12:56') + block(19.2, '2026-12-07 09:00:00'))
    assert r['lat'] == 18.1 and r['link'].endswith('query=18.1,72.5'), r
    assert newest('No locations found.') is None
    print('ok')


if __name__ == '__main__':
    args = sys.argv[1:]
    if args[:1] == ['--selftest']:
        selftest()
    elif args[:1] == ['--fetch']:
        fetch(args[1])
    else:
        saved = os.path.expanduser('~/kova-tracker/tag-id')
        if not args and not os.path.exists(saved):
            sys.exit(__doc__)
        serve(args[0] if args else open(saved).read().strip())
