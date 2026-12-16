from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import EmergencyRequest
from .serializers import EmergencyRequestSerializer
from apps.users.models import DoctorProfile
from apps.users.access import is_staff
from apps.notifications.models import Notification


def _emergencies_for(user):
    if is_staff(user):
        return EmergencyRequest.objects.all()
    if user.role == 'doctor':
        return EmergencyRequest.objects.filter(assigned_doctor__user=user)
    return EmergencyRequest.objects.filter(patient=user)

class EmergencyRequestCreateListView(generics.ListCreateAPIView):
    serializer_class = EmergencyRequestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return _emergencies_for(self.request.user)

    def perform_create(self, serializer):
        # This is a message to a Vigil doctor, NOT an ambulance; the page tells people to call 112 first.
        # Only a doctor who has said they are available for emergencies gets it (never "any approved doctor",
        # who may be asleep and would never know), and they get a real notification.
        duty_doctor = DoctorProfile.objects.filter(
            is_approved=True, is_available_for_emergency=True, user__is_active=True
        ).order_by('updated_at').first()
        status_val = 'assigned' if duty_doctor else 'pending'
        req = serializer.save(patient=self.request.user, assigned_doctor=duty_doctor, status=status_val)
        if duty_doctor:
            Notification.objects.create(
                recipient=duty_doctor.user, notification_type='emergency_alert',
                title='Emergency message from a patient',
                message=(f"{req.patient.full_name} sent an emergency message ({req.get_emergency_type_display()}). "
                         f"Phone: {req.patient.phone_number or 'not given'}. Open your Vigil dashboard now."),
                related_object_id=str(req.id))


class EmergencyRequestDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = EmergencyRequestSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return _emergencies_for(self.request.user)   # was: every emergency, to anyone logged in


class EmergencyResolveView(APIView):
    """The doctor it was sent to (or staff) marks an emergency message handled, so it leaves their waiting list."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        req = EmergencyRequest.objects.filter(pk=pk).select_related('assigned_doctor__user').first()
        mine = req is not None and req.assigned_doctor is not None and req.assigned_doctor.user_id == request.user.id
        if req is None or not (mine or is_staff(request.user)):
            return Response({'error': 'Not found.'}, status=status.HTTP_404_NOT_FOUND)
        req.status = 'resolved'
        req.save(update_fields=['status', 'updated_at'])
        return Response(EmergencyRequestSerializer(req).data)
