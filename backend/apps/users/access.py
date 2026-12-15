"""Who may see what. One place for every patient-data decision in Vigil.

Rules:
- A patient sees only their own records.
- A doctor sees a patient's records only while they have a care relationship: an appointment with them (any
  status except cancelled), or an emergency assigned to them.
- Staff (role admin or is_staff) see everything. Every admin action is visible in the Django admin log.
"""
from __future__ import annotations


def is_staff(user) -> bool:
    return bool(user and user.is_authenticated and (user.role == 'admin' or user.is_staff))


def doctor_profile(user):
    return getattr(user, 'doctor_profile', None) if user and user.is_authenticated else None


def treats(user, patient) -> bool:
    """Does this doctor (a User) have a care relationship with this patient (a User)?"""
    doc = doctor_profile(user)
    if doc is None or patient is None or not doc.is_approved:
        return False
    from apps.appointments.models import Appointment
    from apps.emergency.models import EmergencyRequest
    return (Appointment.objects.filter(doctor=doc, patient=patient).exclude(status='cancelled').exists()
            or EmergencyRequest.objects.filter(assigned_doctor=doc, patient=patient).exists())


def patients_of(user):
    """The patients (User queryset) a doctor currently treats."""
    from apps.users.models import User
    doc = doctor_profile(user)
    if doc is None or not doc.is_approved:
        return User.objects.none()
    return User.objects.filter(
        id__in=list(doc.doctor_appointments.exclude(status='cancelled').values_list('patient_id', flat=True))
        + list(doc.assigned_emergencies.values_list('patient_id', flat=True)))


def can_see_patient(user, patient) -> bool:
    if not (user and user.is_authenticated):
        return False
    return user == patient or is_staff(user) or treats(user, patient)


def in_conversation(user, conv) -> bool:
    if not (user and user.is_authenticated):
        return False
    return conv.patient_id == user.id or conv.doctor.user_id == user.id or is_staff(user)
