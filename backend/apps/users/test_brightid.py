"""Continue with Bright ID: account matching, the one-time ticket, and (when the Bright ID source is available)
the whole sign-in against a real Bright ID server.

    DEBUG=1 python manage.py test apps.users.test_brightid
    BRIGHTID_SRC=<path to bright-id> DEBUG=1 python manage.py test apps.users.test_brightid   # + end to end
"""
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.parse
from pathlib import Path
from unittest import mock

from django.core import signing
from django.test import TestCase, override_settings

from . import brightid
from .models import BrightIDLink, User

CFG = {'issuer': 'https://id.example.org', 'client_id': 'vigil', 'client_secret': 's', 'redirect_uri': 'https://vigil.example.org/api/auth/brightid/callback/'}


def person(sub='bc_1', email='ada@example.org', name='Ada Obi', verified=True):
    return {'sub': sub, 'email': email, 'name': name, 'email_verified': verified}


@override_settings(BRIGHTID=CFG, VIGIL_WEB_ORIGIN='')
class MatchingTests(TestCase):
    def test_new_person_becomes_a_verified_patient_with_no_password(self):
        user, why = brightid.match_user(person())
        self.assertIsNone(why)
        self.assertEqual((user.email, user.first_name, user.last_name, user.role), ('ada@example.org', 'Ada', 'Obi', 'patient'))
        self.assertTrue(user.is_email_verified)
        self.assertFalse(user.has_usable_password())
        self.assertEqual(brightid.match_user(person())[0], user)          # same Bright ID -> same account

    def test_existing_verified_account_is_linked_and_keeps_its_password(self):
        u = User.objects.create_user(email='ada@example.org', password='Old-pass-123x', first_name='Ada', last_name='O',
                                     role='doctor', is_email_verified=True)
        user, _ = brightid.match_user(person())
        self.assertEqual(user, u)
        self.assertTrue(user.check_password('Old-pass-123x'))
        self.assertEqual(BrightIDLink.objects.get(user=u).sub, 'bc_1')

    def test_unconfirmed_account_loses_the_password_nobody_proved(self):
        squatter = User.objects.create_user(email='ada@example.org', password='Squatter-pass-1', first_name='X',
                                            last_name='Y', is_email_verified=False)
        user, _ = brightid.match_user(person())
        self.assertEqual(user, squatter)
        user.refresh_from_db()
        self.assertTrue(user.is_email_verified)
        self.assertFalse(user.has_usable_password())          # the squatter's password no longer works

    def test_never_staff_inactive_or_unverified(self):
        User.objects.create_user(email='boss@example.org', password='x' * 12, first_name='B', last_name='C',
                                 role='admin', is_staff=True, is_email_verified=True)
        self.assertEqual(brightid.match_user(person(email='boss@example.org'))[1], 'staff')
        User.objects.create_user(email='old@example.org', password='x' * 12, first_name='O', last_name='D',
                                 is_active=False, is_email_verified=True)
        self.assertEqual(brightid.match_user(person(sub='bc_2', email='old@example.org'))[1], 'inactive')
        self.assertEqual(brightid.match_user(person(sub='bc_3', email='new@example.org', verified=False))[1], 'unverified')

    def test_one_vigil_account_one_bright_id(self):
        brightid.match_user(person(sub='bc_1'))
        self.assertEqual(brightid.match_user(person(sub='bc_other'))[1], 'other_brightid')

    def test_email_change_at_bright_id_keeps_the_same_account(self):
        user, _ = brightid.match_user(person())
        self.assertEqual(brightid.match_user(person(email='ada.new@example.org'))[0], user)


@override_settings(BRIGHTID=CFG, VIGIL_WEB_ORIGIN='')
class FlowTests(TestCase):
    def test_status_and_off_switch(self):
        self.assertTrue(self.client.get('/api/auth/brightid/status/').json()['enabled'])
        with override_settings(BRIGHTID={}):
            self.assertFalse(self.client.get('/api/auth/brightid/status/').json()['enabled'])
            self.assertEqual(self.client.get('/api/auth/brightid/start/')['Location'], '/login?brightid=off')

    def test_start_sets_a_signed_cookie_and_goes_to_bright_id(self):
        r = self.client.get('/api/auth/brightid/start/')
        self.assertTrue(r['Location'].startswith('https://id.example.org/authorize?'))
        q = urllib.parse.parse_qs(urllib.parse.urlparse(r['Location']).query)
        self.assertEqual(q['code_challenge_method'], ['S256'])
        c = r.cookies['vigil_bid']
        self.assertTrue(c['httponly'])
        self.assertEqual(c['path'], '/api/auth/brightid/')
        self.assertEqual(signing.loads(c.value, salt=brightid.PENDING_SALT)['state'], q['state'][0])

    def test_callback_without_the_cookie_is_refused(self):
        r = self.client.get('/api/auth/brightid/callback/?code=x&state=y')
        self.assertEqual(r['Location'], '/login?brightid=expired')

    def test_callback_ticket_then_exchange_once(self):
        self.client.get('/api/auth/brightid/start/')
        with mock.patch.object(brightid.BrightID, 'finish', return_value=person()):
            r = self.client.get('/api/auth/brightid/callback/?code=c&state=s')
        self.assertTrue(r['Location'].startswith('/auth/brightid#ticket='))
        ticket = r['Location'].split('#ticket=')[1]
        out = self.client.post('/api/auth/brightid/exchange/', {'ticket': ticket}, content_type='application/json')
        self.assertEqual(out.status_code, 200)
        self.assertEqual(out.json()['user']['email'], 'ada@example.org')
        self.assertTrue(out.json()['token'])
        again = self.client.post('/api/auth/brightid/exchange/', {'ticket': ticket}, content_type='application/json')
        self.assertEqual(again.status_code, 400)                        # a ticket works once
        forged = signing.dumps({'uid': out.json()['user']['id'], 'jti': 'x'}, salt='wrong-salt')
        self.assertEqual(self.client.post('/api/auth/brightid/exchange/', {'ticket': forged},
                                          content_type='application/json').status_code, 400)

    def test_failed_bright_id_answer_goes_back_to_login(self):
        self.client.get('/api/auth/brightid/start/')
        with mock.patch.object(brightid.BrightID, 'finish', side_effect=brightid.BrightIDError('state mismatch')):
            r = self.client.get('/api/auth/brightid/callback/?code=c&state=forged')
        self.assertEqual(r['Location'], '/login?brightid=failed')


SRC = os.environ.get('BRIGHTID_SRC')


@unittest.skipUnless(SRC and Path(SRC, 'brightid', 'server.py').exists(), 'set BRIGHTID_SRC to run against a real Bright ID')
class EndToEndTests(TestCase):
    """A real Bright ID server; a person signs up there, then signs in to Vigil with it."""

    def setUp(self):
        sys.path.insert(0, SRC)
        from brightid.mail import Mailer
        from brightid.server import App, serve
        self.tmp = Path(tempfile.mkdtemp())
        self.secret = 'e2e-product-secret'
        self.redirect = 'http://localhost/api/auth/brightid/callback/'
        (self.tmp / 'clients.json').write_text(json.dumps([{'id': 'vigil', 'name': 'Vigil', 'redirect_uris': [self.redirect],
                                                            'secret_sha256': hashlib.sha256(self.secret.encode()).hexdigest()}]))
        self.mail = Mailer({})
        self.app = App(db_path=self.tmp / 'id.sqlite3', keys_dir=self.tmp / 'keys', clients_path=self.tmp / 'clients.json',
                       issuer='http://127.0.0.1', pepper='p', secure_cookies=False, mailer=self.mail)
        self.httpd = serve(self.app, port=0)
        self.base = f'http://127.0.0.1:{self.httpd.server_address[1]}'
        self.app.issuer = self.base
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        sys.path.insert(0, str(Path(SRC) / 'tests'))
        from test_brightid import Browser
        self.browser = Browser(self.base)

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.app.accounts.db.close()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_sign_up_at_bright_id_then_into_vigil(self):
        b = self.browser
        b.post_form('/signup', '/signup', {'name': 'Chidi Eze', 'email': 'chidi@example.org', 'password': 'Harmattan-wind-62'})
        b.post_form('/verify?email=chidi@example.org', '/verify', {'email': 'chidi@example.org', 'code': self.mail.outbox[-1][2]})
        cfg = {'issuer': self.base, 'client_id': 'vigil', 'client_secret': self.secret, 'redirect_uri': self.redirect}
        with override_settings(BRIGHTID=cfg, VIGIL_WEB_ORIGIN=''):
            r = self.client.get('/api/auth/brightid/start/')                  # Vigil -> Bright ID
            code, h, html = b.go(r['Location'])
            self.assertIn('Continue to Vigil', html)
            nxt = '/authorize?' + urllib.parse.urlparse(r['Location']).query
            code, h, _ = b.post_form(nxt, '/consent', {})                      # person agrees
            back = urllib.parse.urlparse(h['Location'])
            self.assertEqual(back.path, '/api/auth/brightid/callback/')
            r = self.client.get(back.path + '?' + back.query)                 # Bright ID -> Vigil
            self.assertTrue(r['Location'].startswith('/auth/brightid#ticket='), r['Location'])
            out = self.client.post('/api/auth/brightid/exchange/', {'ticket': r['Location'].split('#ticket=')[1]},
                                   content_type='application/json').json()
        self.assertEqual((out['user']['email'], out['user']['first_name'], out['user']['role']), ('chidi@example.org', 'Chidi', 'patient'))
        me = self.client.get('/api/auth/me/', HTTP_AUTHORIZATION='Bearer ' + out['token'])
        self.assertEqual(me.status_code, 200)
        self.assertTrue(re.match(r'bc_', BrightIDLink.objects.get().sub))
