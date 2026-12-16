"""The triage Guard: hard safety rules that can only make Vigil's answer safer, with a Receipt for each one."""
import os
import tempfile

from django.test import TestCase
from rest_framework.test import APIClient

from apps.users.test_security import make_user

from . import receipts, triage_guard
from .models import AIAssessment
from .services import HealthAssessmentService


def assess(symptoms, notes='', answers=None):
    engine = HealthAssessmentService().perform_assessment(symptoms, notes, answers or {})
    return triage_guard.apply(engine, symptoms, notes, answers or {})


class GuardRuleTests(TestCase):
    def level(self, symptoms, notes='', answers=None):
        return assess(symptoms, notes, answers)[0]['severity']

    def test_single_warning_signs_are_emergencies(self):
        for symptoms, notes in [
            (['chest pain'], ''),                                  # on its own, without breathlessness
            (['headache'], 'my face drooping and slurred speech'),
            (['cough'], 'coughing up blood since morning'),
            (['rash'], 'my throat is swelling, swollen tongue'),
            (['tiredness'], 'I want to end my life'),
            (['stomach ache'], 'my child swallowed bleach'),
            (['fever'], 'fever and stiff neck'),
            (['fever'], 'very drowsy and cannot drink'),
            (['bleeding'], 'I am 30 weeks pregnant and bleeding'),
        ]:
            with self.subTest(notes=notes or symptoms):
                self.assertEqual(self.level(symptoms, notes), 'EMERGENCY')

    def test_baby_fever(self):
        self.assertEqual(self.level(['fever'], '', {'age': '6 weeks... 1 month'}), 'EMERGENCY')
        self.assertEqual(self.level(['fever'], '', {'age (months)': '2'}), 'EMERGENCY')
        self.assertEqual(self.level(['fever'], '', {'age': '25'}), 'URGENT')

    def test_any_fever_is_at_least_urgent(self):
        self.assertEqual(self.level(['fever'], 'mild fever since yesterday'), 'URGENT')

    def test_denials_do_not_fire(self):
        out, d = assess(['back pain'], 'no chest pain, no shortness of breath, I do not have a fever')
        self.assertNotIn('chest_pain', [f.rule for f in d.findings])
        self.assertNotIn('breathing', [f.rule for f in d.findings])
        self.assertNotEqual(out['severity'], 'EMERGENCY')

    def test_never_lowers_the_engine(self):
        engine = {'severity': 'EMERGENCY', 'summary': 'x', 'medication_recommendations': []}
        out, d = triage_guard.apply(engine, ['sore toe'], '', {})
        self.assertEqual(out['severity'], 'EMERGENCY')
        self.assertFalse(d.raised)

    def test_emergency_removes_medicine_and_says_112(self):
        out, d = assess(['chest pain'])
        self.assertEqual(out['medication_recommendations'], [])
        self.assertIn('112', out['summary'])
        self.assertIn('112', out['when_to_visit_clinic'][0])
        self.assertEqual(out['severity_tier'], triage_guard.TIERS['EMERGENCY'])

    def test_raised_result_drops_the_engines_milder_advice(self):
        """Seen in the browser: 'chest pain' alone was raised to EMERGENCY but still advised sleep and box breathing."""
        engine = HealthAssessmentService().perform_assessment(['Chest Pain'], '', {})
        out, d = triage_guard.apply(engine, ['Chest Pain'], '', {})
        self.assertTrue(d.raised)
        advice = ' '.join(out['what_to_do_and_not_do']['safe_supportive_actions']).lower()
        self.assertIn('112', advice)
        for mild in ('sleep', 'breathing', 'walk'):
            self.assertNotIn(mild, advice)
        self.assertEqual(out['possible_conditions'], [])
        self.assertTrue(all('chest pain' in r['description'] for r in out['clinical_reasoning']))

    def test_not_raised_keeps_the_engines_advice(self):
        engine = {'severity': 'EMERGENCY', 'summary': 'x', 'medication_recommendations': [],
                  'what_to_do_and_not_do': {'safe_supportive_actions': ['engine advice'], 'strictly_avoid': []}}
        out, _ = triage_guard.apply(engine, ['sore toe'], '', {})
        self.assertEqual(out['what_to_do_and_not_do']['safe_supportive_actions'], ['engine advice'])

    def test_no_doses_ever(self):
        out, _ = assess(['back pain'], 'lower back ache after lifting')
        for m in out['medication_recommendations']:
            self.assertNotRegex(m['usage_guidance'], r'\d')

    def test_no_medicine_for_children_or_in_pregnancy(self):
        self.assertEqual(assess(['back pain'], 'I am pregnant, lower back ache')[0]['medication_recommendations'], [])
        self.assertEqual(assess(['back pain'], '', {'age': '8'})[0]['medication_recommendations'], [])

    def test_self_harm_asks_for_a_person(self):
        out, d = assess(['low mood'], 'I keep thinking about suicide')
        self.assertTrue(out['needs_doctor_follow_up'])
        self.assertTrue(d.needs_person)

    def test_rules_are_drafts_until_a_doctor_signs(self):
        self.assertTrue(all(r.status == 'draft' for r in triage_guard.TRIAGE.rules))
        self.assertIn('draft', triage_guard.TRIAGE.label)


class GuardInTheAppTests(TestCase):
    def setUp(self):
        self.book = receipts.reset_for_tests(os.path.join(tempfile.mkdtemp(), 'receipts.sqlite3'))
        self.user = make_user('pat@example.test')
        self.c = APIClient()
        self.c.force_authenticate(self.user)

    def tearDown(self):
        self.book.db.close()

    def post(self, symptoms, notes=''):
        r = self.c.post('/api/ai/assess/', {'symptoms': symptoms, 'symptom_notes': notes, 'answers': {}}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        return r.json()

    def test_assessment_is_guarded_and_receipted(self):
        body = self.post(['chest pain'], 'started an hour ago')
        self.assertEqual(body['severity'], 'EMERGENCY')
        self.assertTrue(body['safety_notes'])
        a = AIAssessment.objects.get(pk=body['id'])
        self.assertEqual(a.guard_ruleset, triage_guard.TRIAGE.label)
        self.assertNotEqual(a.engine_severity, '')
        rows = self.book.find(product='vigil', action='triage.assessment')
        self.assertEqual(len(rows), 1)
        self.assertEqual(a.receipt_seq, rows[0]['seq'])
        self.assertEqual(self.book.verify(), (True, None))

    def test_receipt_holds_no_health_details_or_identity(self):
        self.post(['chest pain'], 'started an hour ago')
        row = self.book.find()[0]
        flat = str(row).lower()
        for private in ('chest', 'hour ago', 'pat@example.test', 'pat', str(self.user.pk)):
            self.assertNotIn(private, flat.replace('chest_pain', ''))
        self.assertEqual(row['actor'], receipts.pseudonym(self.user.pk))
        self.assertIn('chest_pain', row['outcome'])          # which rule fired is kept; the words are not
