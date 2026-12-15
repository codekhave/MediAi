"""Vigil security tests: every hole found in the 15 Dec review, attacked and proven closed.

Run: DEBUG=1 python manage.py test apps.users.test_security
"""
import datetime
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.appointments.models import Appointment, Payment
from apps.chat.models import Conversation, Message
from apps.documents.models import MedicalDocument
from apps.emergency.models import EmergencyRequest
from apps.users.models import DoctorProfile, EmailVerificationOTP, User


def make_user(email, role='patient', approved=True):
    u = User.objects.create_user(email=email, password='Str0ng-pass!', first_name=email.split('@')[0],
                                 last_name='Test', role=role, is_email_verified=True)
    if role == 'doctor':
        DoctorProfile.objects.create(user=u, licence_number=f'MDCN-{email}', is_approved=approved)
    return u


def client_for(user):
    c = APIClient()
    c.force_authenticate(user)
    return c


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class AccountTakeover(TestCase):
    def setUp(self):
        self.victim = make_user('victim@x.ng')

    def test_otp_status_endpoint_is_gone(self):
        APIClient().post('/api/auth/forgot-password/', {'email': 'victim@x.ng'}, format='json')
        r = APIClient().post('/api/auth/otp-status/', {'email': 'victim@x.ng', 'purpose': 'password_reset'},
                             format='json')
        self.assertEqual(r.status_code, 404)
        self.assertNotIn('otp_code', r.content.decode())

    def test_a_reset_code_never_logs_anyone_in(self):
        APIClient().post('/api/auth/forgot-password/', {'email': 'victim@x.ng'}, format='json')
        code = EmailVerificationOTP.objects.filter(user=self.victim, purpose='password_reset').last().otp_code
        r = APIClient().post('/api/auth/verify-otp/', {'email': 'victim@x.ng', 'otp': code,
                                                       'purpose': 'password_reset'}, format='json')
        self.assertEqual(r.status_code, 400)
        self.assertNotIn('token', r.json())

    def test_forgot_password_does_not_reveal_who_has_an_account(self):
        a = APIClient().post('/api/auth/forgot-password/', {'email': 'victim@x.ng'}, format='json').json()
        b = APIClient().post('/api/auth/forgot-password/', {'email': 'nobody@x.ng'}, format='json').json()
        self.assertEqual(a['message'].replace('victim', 'X'), b['message'].replace('nobody', 'X'))


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class SignUp(TestCase):
    def test_nobody_can_sign_up_as_admin(self):
        r = APIClient().post('/api/auth/register/', {'email': 'evil@x.ng', 'password': 'Str0ng-pass!',
                                                     'first_name': 'E', 'last_name': 'V', 'role': 'admin'},
                             format='json')
        self.assertEqual(r.status_code, 400)
        self.assertFalse(User.objects.filter(email='evil@x.ng').exists())

    def test_doctors_wait_for_mdcn_verification(self):
        r = APIClient().post('/api/auth/register/', {'email': 'doc@x.ng', 'password': 'Str0ng-pass!',
                                                     'first_name': 'D', 'last_name': 'R', 'role': 'doctor'},
                             format='json')
        self.assertEqual(r.status_code, 400)                       # no MDCN number, no account
        r = APIClient().post('/api/auth/register/', {'email': 'doc@x.ng', 'password': 'Str0ng-pass!',
                                                     'first_name': 'D', 'last_name': 'R', 'role': 'doctor',
                                                     'licence_number': '12345'}, format='json')
        self.assertEqual(r.status_code, 201)
        self.assertFalse(DoctorProfile.objects.get(user__email='doc@x.ng').is_approved)


class PatientData(TestCase):
    def setUp(self):
        self.ada, self.bola = make_user('ada@x.ng'), make_user('bola@x.ng')
        self.doc, self.other_doc = make_user('doc@x.ng', 'doctor'), make_user('doc2@x.ng', 'doctor')
        self.appt = Appointment.objects.create(patient=self.ada, doctor=self.doc.doctor_profile,
                                               date=datetime.date(2027, 1, 5), start_time=datetime.time(9),
                                               end_time=datetime.time(9, 30), reason='cough')
        Payment.objects.create(appointment=self.appt, amount=5000, status='pending', transaction_reference='T1')
        self.record = MedicalDocument.objects.create(
            patient=self.ada, title='Blood test',
            file=SimpleUploadedFile('blood.pdf', b'%PDF-1.4 private', content_type='application/pdf'))
        self.sos = EmergencyRequest.objects.create(patient=self.ada, notes='chest pain')

    def tearDown(self):
        self.record.file.delete(save=False)

    def test_another_patient_cannot_see_or_change_an_emergency(self):
        c = client_for(self.bola)
        self.assertEqual(c.get(f'/api/emergency/{self.sos.id}/').status_code, 404)
        self.assertEqual(c.patch(f'/api/emergency/{self.sos.id}/', {'status': 'resolved'}, format='json')
                         .status_code, 404)

    def test_a_doctor_sees_only_their_own_patients_records(self):
        self.assertEqual(len(client_for(self.doc).get('/api/documents/').json()), 1)       # Ada is their patient
        self.assertEqual(client_for(self.other_doc).get('/api/documents/').json(), [])
        self.assertEqual(client_for(self.other_doc).get(f'/api/documents/{self.record.id}/').status_code, 404)

    def test_a_doctor_can_never_delete_a_patients_record(self):
        self.assertEqual(client_for(self.doc).delete(f'/api/documents/{self.record.id}/').status_code, 403)
        self.assertTrue(MedicalDocument.objects.filter(id=self.record.id).exists())

    def test_files_only_through_a_signed_expiring_link(self):
        data = client_for(self.ada).get('/api/documents/').json()[0]
        self.assertNotIn('file', data)                                        # no raw storage path
        self.assertIn('/api/files/', data['document_url'])
        path = data['document_url'].split('testserver')[-1]
        r = APIClient().get(path)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b''.join(r.streaming_content), b'%PDF-1.4 private')
        self.assertEqual(APIClient().get(path[:-5] + 'xxxx/').status_code, 404)    # tampered
        with mock.patch('apps.users.files.MAX_AGE', -1):
            self.assertEqual(APIClient().get(path).status_code, 404)                # expired

    def test_consultation_notes_are_private(self):
        client_for(self.doc).post(f'/api/appointments/{self.appt.id}/notes/', {'diagnosis': 'flu'}, format='json')
        self.assertEqual(client_for(self.bola).get(f'/api/appointments/{self.appt.id}/notes/').status_code, 404)
        self.assertEqual(client_for(self.ada).get(f'/api/appointments/{self.appt.id}/notes/').status_code, 200)

    def test_nobody_confirms_their_own_payment(self):
        self.assertEqual(client_for(self.ada).post(f'/api/appointments/{self.appt.id}/pay/').status_code, 403)
        self.assertEqual(Payment.objects.get(appointment=self.appt).status, 'pending')

    def test_a_patient_cannot_confirm_or_move_their_appointment(self):
        c = client_for(self.ada)
        self.assertEqual(c.patch(f'/api/appointments/{self.appt.id}/', {'status': 'confirmed'}, format='json')
                         .status_code, 403)
        self.assertEqual(c.patch(f'/api/appointments/{self.appt.id}/', {'status': 'cancelled'}, format='json')
                         .status_code, 200)

    def test_unverified_doctors_cannot_be_booked(self):
        pending = make_user('new@x.ng', 'doctor', approved=False)
        r = client_for(self.bola).post('/api/appointments/', {
            'doctor': str(pending.doctor_profile.id), 'date': '2027-01-06', 'start_time': '10:00',
            'end_time': '10:30', 'reason': 'x'}, format='json')
        self.assertEqual(r.status_code, 400)


class Chat(TestCase):
    def setUp(self):
        self.ada, self.bola = make_user('ada@x.ng'), make_user('bola@x.ng')
        self.doc = make_user('doc@x.ng', 'doctor')
        self.conv = Conversation.objects.create(patient=self.ada, doctor=self.doc.doctor_profile)
        Message.objects.create(conversation=self.conv, sender=self.ada, content='my private symptoms')

    def test_outsiders_cannot_read_or_post(self):
        c = client_for(self.bola)
        self.assertEqual(c.get(f'/api/chat/conversations/{self.conv.id}/messages/').json(), [])
        self.assertEqual(c.post(f'/api/chat/conversations/{self.conv.id}/messages/', {'content': 'hi'})
                         .status_code, 400)

    def test_a_doctor_cannot_open_a_chat_with_a_stranger(self):
        r = client_for(self.doc).post('/api/chat/conversations/', {'patient_id': str(self.bola.id)}, format='json')
        self.assertEqual(r.status_code, 404)


class Production(TestCase):
    def test_settings_refuse_to_run_unsafely(self):
        import importlib, os
        import mediai_backend.settings as st
        with mock.patch.dict(os.environ, {'DEBUG': '0', 'SECRET_KEY': ''}, clear=False):
            with self.assertRaises(Exception):
                importlib.reload(st)
        with mock.patch.dict(os.environ, {'DEBUG': '0', 'SECRET_KEY': '', 'DJANGO_SECRET_KEY': ''}, clear=False):
            with self.assertRaises(Exception):
                importlib.reload(st)
        with mock.patch.dict(os.environ, {'DEBUG': '0', 'SECRET_KEY': 'x' * 50, 'DATABASE_URL': ''}, clear=False):
            with self.assertWarns(UserWarning):
                importlib.reload(st)
            self.assertFalse(st.DEBUG)
        importlib.reload(st)


class Seed(TestCase):
    def test_seed_makes_no_accounts_and_locks_old_demo_ones(self):
        from django.core.management import call_command
        from apps.community.models import HealthArticle
        old = User.objects.create_superuser(email='admin@mediai.com', password='admin123', first_name='S',
                                            last_name='A')
        call_command('seed_data', stdout=open('NUL' if __import__('os').name == 'nt' else '/dev/null', 'w'))
        old.refresh_from_db()
        self.assertFalse(old.is_active or old.is_superuser or old.has_usable_password())
        self.assertFalse(APIClient().post('/api/auth/login/', {'email': 'admin@mediai.com', 'password': 'admin123'},
                                          format='json').status_code == 200)
        self.assertEqual(User.objects.filter(is_active=True).count(), 0)
        self.assertTrue(HealthArticle.objects.exists())
        self.assertFalse(HealthArticle.objects.exclude(views_count=0).exists())
        self.assertEqual(set(HealthArticle.objects.values_list('author_name_display', flat=True)), {'Vigil Editorial'})
