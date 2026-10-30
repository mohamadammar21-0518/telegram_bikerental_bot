"""Private n8n tracking helper. SQLite holds ride state; no third-party packages."""
import hashlib
import hmac
import json
import math
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse


class Rejected(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Tracker:
    def __init__(self, path, secret, page_url):
        if len(secret) < 32:
            raise ValueError('TRACKING_SECRET must contain at least 32 characters')
        self.path, self.secret, self.page_url = path, secret.encode(), page_url.rstrip('/')
        with self.db() as db:
            db.execute('CREATE TABLE IF NOT EXISTS rides (id TEXT PRIMARY KEY, bike TEXT, owner TEXT, active INTEGER, data TEXT)')
            db.execute('CREATE UNIQUE INDEX IF NOT EXISTS one_bike ON rides(bike) WHERE active=1')
            db.execute('CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON rides(owner) WHERE active=1')
            db.execute('CREATE TABLE IF NOT EXISTS commands (id TEXT PRIMARY KEY, response TEXT, created REAL)')

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.path, timeout=15)
        try:
            db.execute('BEGIN IMMEDIATE')
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def token(self, ride):
        digest = hmac.new(self.secret, (ride['id'] + ':' + str(ride['expires'])).encode(), hashlib.sha256).hexdigest()
        return ride['id'] + '.' + digest

    def save(self, db, ride):
        db.execute('INSERT OR REPLACE INTO rides VALUES (?,?,?,?,?)',
                   (ride['id'], ride['bike'], ride['owner'], int(ride['state'] not in ('finished', 'expired')), json.dumps(ride)))

    def expire(self, db, now):
        for (data,) in db.execute('SELECT data FROM rides WHERE active=1').fetchall():
            ride = json.loads(data)
            if ride['expires'] <= now:
                ride['state'] = 'expired'
                self.save(db, ride)
        # Expired sessions are not silently made available: commands require explicit finish acknowledgement.
        db.execute('DELETE FROM commands WHERE created < ?', (now - 7 * 86400,))

    def public(self, ride, now):
        return {'rideId': ride['id'], 'bike': ride['bike'], 'state': ride['state'],
                'distanceKm': round(ride['meters'] / 1000, 3), 'startedAt': ride['started'],
                'finishedAt': ride.get('finished'), 'lastFixAt': ride.get('last', {}).get('ts'),
                'stale': not ride.get('last') or now - ride['last']['ts'] > 60,
                'gaps': ride['gaps'], 'estimated': True, 'lastSeq': ride['seq'],
                'rideSeconds': max(0, int((ride.get('finished') or now) - ride['started'])) if ride['started'] else 0,
                'reservedSeconds': max(0, int((ride.get('finished') or now) - ride['created']))}

    def command(self, body, now=None):
        now = time.time() if now is None else now
        request = body['request']
        owner, bike, action = str(request['sender']), str(request.get('bike', '')), request['command']
        if not owner.isdigit() or action not in ('take', 'finish', 'trip', 'out', 'rent', 'status'):
            raise Rejected('Invalid command')
        if action != 'status' and (not bike.isdigit() or int(bike) < 1):
            raise Rejected('Invalid bike')
        with self.db() as db:
            self.expire(db, now)
            message_id = str(request.get('messageId', ''))
            key = owner + ':' + message_id if message_id else ''
            if key:
                cached = db.execute('SELECT response FROM commands WHERE id=?', (key,)).fetchone()
                if cached:
                    return json.loads(cached[0])
            rows = [json.loads(r[0]) for r in db.execute('SELECT data FROM rides').fetchall()]
            occupied = [r for r in rows if r['state'] != 'finished']
            current = next((r for r in occupied if r['bike'] == bike), None)
            response = {'allowed': True}
            if action in ('out', 'rent') and current:
                response = {'allowed': False, 'reply': f'Bike {bike} has an unfinished partner ride. Its owner must send finish {bike}.'}
            elif action == 'status':
                response['reply'] = '\n'.join(f"Bike {r['bike']} — partner ride ({r['state']})" for r in occupied) or 'No partner rides.'
            elif action == 'take':
                if bike in [str(b) for b in body.get('openBikes', [])]:
                    response = {'allowed': False, 'reply': f'Bike {bike} is already rented out.'}
                elif current and current['owner'] != owner:
                    response = {'allowed': False, 'reply': f'Bike {bike} is already assigned to another partner.'}
                elif current and current['state'] == 'expired':
                    response = {'allowed': False, 'reply': f'Tracking expired. Confirm return with finish {bike} before taking it again.'}
                elif any(r['owner'] == owner and r['bike'] != bike for r in occupied):
                    response = {'allowed': False, 'reply': 'Finish your previous partner ride first.'}
                else:
                    if not current:
                        current = {'id': secrets.token_hex(16), 'bike': bike, 'owner': owner,
                                   'created': now, 'expires': int(now + 12 * 3600), 'state': 'waiting',
                                   'started': None, 'meters': 0, 'seq': -1, 'gaps': 0, 'candidate': None}
                        self.save(db, current)
                    response['reply'] = f"Bike {bike} reserved. Open this private link and allow location:\n{self.page_url}/#token={self.token(current)}\nKeep the page visible. Send finish {bike} when returned. Link expires in at most 12 hours."
            elif action in ('finish', 'trip'):
                if not current:
                    current = next((r for r in sorted(rows, key=lambda r: r['created'], reverse=True) if r['bike'] == bike and r['owner'] == owner), None)
                if not current or current['owner'] != owner:
                    response = {'allowed': False, 'reply': 'No ride belonging to you was found for that bike.'}
                else:
                    if action == 'finish' and current['state'] != 'finished':
                        current.update(state='finished', finished=now)
                        self.save(db, current)
                    response.update(self.public(current, now))
                    response['reply'] = f"Bike {bike}: {current['state']}. Estimated distance {current['meters']/1000:.2f} km; ride time {response['rideSeconds']//60} min; tracking gaps {current['gaps']}."
            if key:
                db.execute('INSERT INTO commands VALUES (?,?,?)', (key, json.dumps(response), now))
            return response

    def event(self, body, token, now=None):
        now = time.time() if now is None else now
        with self.db() as db:
            row = db.execute('SELECT data FROM rides WHERE id=?', (token.split('.')[0],)).fetchone()
            if not row:
                raise Rejected('Invalid tracking link', 401)
            ride = json.loads(row[0])
            if not hmac.compare_digest(token, self.token(ride)):
                raise Rejected('Invalid tracking link', 401)
            if now >= ride['expires']:
                raise Rejected('Tracking link expired; finish the ride through WhatsApp', 410)
            action = body.get('action')
            if action not in ('status', 'consent', 'points', 'finish'):
                raise Rejected('Invalid action')
            if action == 'status' or ride['state'] == 'finished':
                return self.public(ride, now)
            if action == 'consent':
                if body.get('consent') is not True:
                    raise Rejected('Explicit consent is required')
                ride.setdefault('consented', now)
            elif action == 'finish':
                ride.update(state='finished', finished=now)
            else:
                if not ride.get('consented'):
                    raise Rejected('Allow tracking first', 403)
                seq = body.get('seq')
                if type(seq) is not int or seq < 0:
                    raise Rejected('Invalid batch sequence')
                if seq <= ride['seq']:
                    return self.public(ride, now)
                if seq != ride['seq'] + 1:
                    raise Rejected('Retry the missing batch before sending a new one', 409)
                points = body.get('points')
                if not isinstance(points, list) or not 1 <= len(points) <= 60:
                    raise Rejected('Send 1 to 60 points per batch')
                for point in points:
                    self.point(ride, point, now)
                ride['seq'] = seq
            self.save(db, ride)
            return self.public(ride, now)

    @staticmethod
    def point(ride, p, now):
        if not isinstance(p, dict) or any(type(p.get(k)) not in (int, float) or not math.isfinite(p[k]) for k in ('lat', 'lon', 'accuracy', 'ts')):
            raise Rejected('Invalid GPS point')
        if not (-90 <= p['lat'] <= 90 and -180 <= p['lon'] <= 180 and 0 <= p['accuracy'] <= 10000):
            raise Rejected('Invalid coordinates or accuracy')
        if p['ts'] < ride.get('consented', now) - 5 or p['ts'] > now + 30:
            raise Rejected('GPS timestamp outside this session')
        if p['accuracy'] > 35:
            return
        last = ride.get('last')
        if last:
            dt = p['ts'] - last['ts']
            if dt <= 0:
                return
            if dt > 60:
                ride['gaps'] += 1
                ride['candidate'] = None
            else:
                lat1, lat2 = math.radians(last['lat']), math.radians(p['lat'])
                a = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(math.radians(p['lon']-last['lon'])/2)**2
                meters = 6371000 * 2 * math.asin(min(1, math.sqrt(a)))
                speed = meters / dt * 3.6
                if speed > 160:
                    return  # Discard a jump without poisoning the next baseline.
                if ride['started'] is None:
                    if speed >= 10 and meters > max(5, (p['accuracy'] + last['accuracy'])/2):
                        c = ride['candidate'] or {'ts': last['ts'], 'meters': 0}
                        c['meters'] += meters
                        ride['candidate'] = c
                        if p['ts'] - c['ts'] >= 15:
                            ride.update(started=c['ts'], state='moving', meters=c['meters'], candidate=None)
                    else:
                        ride['candidate'] = None
                elif meters > max(3, (p['accuracy'] + last['accuracy'])/2):
                    ride['meters'] += meters
        ride['last'] = {k: p[k] for k in ('lat', 'lon', 'accuracy', 'ts')}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not log tokens, GPS positions or phone numbers.

    def do_POST(self):
        try:
            if not hmac.compare_digest(self.headers.get('X-Tracking-Key', ''), self.server.tracker.secret.decode()):
                raise Rejected('Unauthorized', 401)
            length = int(self.headers.get('Content-Length', 0))
            if not 0 < length <= 32768:
                raise Rejected('Invalid request size', 413)
            body = json.loads(self.rfile.read(length))
            path = urlparse(self.path).path
            if path == '/command':
                result = self.server.tracker.command(body)
            elif path == '/event':
                result = self.server.tracker.event(body, self.headers.get('X-Ride-Token', ''))
            else:
                raise Rejected('Not found', 404)
            status = 200
        except Rejected as e:
            result, status = {'error': str(e)}, e.status
        except (ValueError, KeyError, TypeError):
            result, status = {'error': 'Invalid request'}, 400
        except Exception:
            result, status = {'error': 'Tracking temporarily unavailable'}, 503
        data = json.dumps(result).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == '__main__':
    server = ThreadingHTTPServer(('0.0.0.0', 8090), Handler)
    server.tracker = Tracker(os.environ.get('TRACKING_DB', '/data/tracking.sqlite'), os.environ['TRACKING_SECRET'], os.environ['TRACKING_PAGE_URL'])
    server.serve_forever()
