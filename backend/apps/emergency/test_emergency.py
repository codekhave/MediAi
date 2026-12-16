"""The emergency message: never a fake dispatch. It goes only to a doctor on emergency duty, who is notified."""
from django.test import TestCase
from rest_framework.test import APIClient

from apps.notifications.models import Notification
from apps.users.models import DoctorProfile
from apps.users.test_security import make_user


class EmergencyMessageTests(TestCase):
    def setUp(self):
        self.patient = make_user('pat@example.test')
        self.c = APIClient()
        self.c.force_authenticate(self.patient)

    def send(self):
        r = self.c.post('/api/emergency/', {'emergency_type': 'cardiac', 'location_address': 'Yaba', 'notes': ''}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()

    def doctor(self, email, on_duty):
        u = make_user(email, role='doctor')
        DoctorProfile.objects.filter(user=u).update(is_available_for_emergency=on_duty)
        return u

    def test_off_duty_doctors_are_never_assigned(self):
        self.doctor('offduty@example.test', on_duty=False)
        body = self.send()
        self.assertEqual(body['status'], 'pending')
        self.assertIsNone(body['assigned_doctor'])
        self.assertEqual(Notification.objects.count(), 0)

    def test_on_duty_doctor_is_assigned_and_notified(self):
        self.doctor('offduty@example.test', on_duty=False)
        duty = self.doctor('duty@example.test', on_duty=True)
        body = self.send()
        self.assertEqual(body['status'], 'assigned')
        n = Notification.objects.get()
        self.assertEqual((n.recipient, n.notification_type, n.related_object_id), (duty, 'emergency_alert', body['id']))

    def test_doctor_cannot_change_their_mdcn_number_after_approval(self):
        doc = self.doctor('doc@example.test', on_duty=False)
        before = DoctorProfile.objects.get(user=doc).licence_number
        c = APIClient()
        c.force_authenticate(doc)
        r = c.patch('/api/auth/me/', {'doctor_profile': {'licence_number': 'SWAPPED-123', 'is_available_for_emergency': True}}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        p = DoctorProfile.objects.get(user=doc)
        self.assertEqual(p.licence_number, before)
        self.assertTrue(p.is_available_for_emergency)      # the duty switch itself still works

    def test_only_the_assigned_doctor_can_mark_it_handled(self):
        duty = self.doctor('duty@example.test', on_duty=True)
        other = self.doctor('other@example.test', on_duty=False)
        body = self.send()
        for who, code in ((self.patient, 404), (other, 404), (duty, 200)):
            c = APIClient()
            c.force_authenticate(who)
            self.assertEqual(c.post(f"/api/emergency/{body['id']}/resolve/").status_code, code)
        self.assertEqual(self.c.get('/api/emergency/').json()[0]['status'], 'resolved')
