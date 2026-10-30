import concurrent.futures
import os
import tempfile
import unittest
from service import Tracker, Rejected


class TrackingTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, 'test.sqlite')
        self.t = Tracker(self.path, 'a' * 64, 'https://example.pages.dev')
        self.now = 1800000000

    def tearDown(self):
        self.tmp.cleanup()

    def cmd(self, action='take', owner='60111', bike='3', message=None, open_bikes=None):
        return self.t.command({'request': {'command': action, 'sender': owner, 'bike': bike,
                                          'messageId': message or action + owner + bike},
                               'openBikes': open_bikes or []}, now=self.now)

    def start(self):
        result = self.cmd()
        token = result['reply'].split('#token=')[1].split('\n')[0]
        self.t.event({'action': 'consent', 'consent': True}, token, self.now)
        return token

    def points(self, token, seq=0, points=None):
        points = points or [{'lat': 3, 'lon': 101 + i*0.0002, 'accuracy': 4,
                             'ts': self.now + i*5} for i in range(5)]
        return self.t.event({'action': 'points', 'seq': seq, 'points': points}, token, self.now+30)

    def test_durable_start_distance_and_duplicate(self):
        token = self.start()
        first = self.points(token)
        self.assertEqual(first['state'], 'moving')
        self.assertAlmostEqual(first['distanceKm'], .089, delta=.004)
        self.t = Tracker(self.path, 'a'*64, 'https://example.pages.dev')
        self.assertEqual(self.points(token)['distanceKm'], first['distanceKm'])
        self.assertEqual(self.cmd('trip')['distanceKm'], first['distanceKm'])

    def test_auth_consent_expiry_and_owner(self):
        token = self.start()
        with self.assertRaises(Rejected):
            self.t.event({'action':'status'}, token+'bad', self.now)
        with self.assertRaises(Rejected):
            self.t.event({'action':'status'}, token, self.now+43201)
        self.assertFalse(self.cmd('finish', owner='60222')['allowed'])
        self.assertFalse(self.cmd('take', owner='60222')['allowed'])
        self.assertFalse(self.cmd('take', bike='4')['allowed'])
        self.assertFalse(self.cmd('out')['allowed'])
        self.assertEqual(self.cmd('finish')['state'], 'finished')
        self.assertTrue(self.cmd('out', message='new-out')['allowed'])

    def test_consent_required_and_no_client_distance(self):
        result = self.cmd()
        token = result['reply'].split('#token=')[1].split('\n')[0]
        with self.assertRaises(Rejected):
            self.points(token)
        self.t.event({'action':'consent','consent':True}, token, self.now)
        result = self.t.event({'action':'status','distanceKm':999999}, token, self.now)
        self.assertEqual(result['distanceKm'], 0)

    def test_jitter_gaps_and_bad_order(self):
        token = self.start()
        points = [{'lat':3,'lon':101+i*.000001,'accuracy':10,'ts':self.now+i*5} for i in range(5)]
        self.assertEqual(self.points(token, points=points)['state'], 'waiting')
        with self.assertRaises(Rejected):
            self.points(token, seq=2)
        late = [{'lat':3,'lon':101.1,'accuracy':4,'ts':self.now+100}]
        result = self.t.event({'action':'points','seq':1,'points':late}, token, self.now+100)
        self.assertEqual(result['gaps'], 1)
        self.assertEqual(result['distanceKm'], 0)

    def test_finish_retries_and_no_post_finish_points(self):
        token = self.start()
        self.points(token)
        first = self.t.event({'action':'finish'}, token, self.now+30)
        second = self.t.event({'action':'finish'}, token, self.now+40)
        self.assertEqual(first['finishedAt'], second['finishedAt'])
        self.assertEqual(self.points(token,seq=1)['distanceKm'], first['distanceKm'])
        self.assertEqual(self.cmd('finish')['state'], 'finished')

    def test_rented_bike_and_repeated_take(self):
        self.assertFalse(self.cmd(open_bikes=['3'])['allowed'])
        a = self.cmd(message='next-take')
        b = self.cmd(message='next-take')
        self.assertEqual(a, b)
        self.assertIn('#token=', a['reply'])

    def test_concurrent_reservation(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda owner: self.cmd(owner=owner), ['60111','60222']))
        self.assertEqual(sum(r['allowed'] for r in responses), 1)

    def test_expired_ride_still_blocks_bike_until_acknowledged(self):
        self.start()
        self.now += 43201
        self.assertFalse(self.cmd('out')['allowed'])
        self.assertEqual(self.cmd('finish')['state'], 'finished')
        self.assertTrue(self.cmd('out', message='after-finish')['allowed'])


if __name__ == '__main__':
    unittest.main()
