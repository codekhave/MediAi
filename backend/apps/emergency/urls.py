from django.urls import path
from .views import EmergencyRequestCreateListView, EmergencyRequestDetailView, EmergencyResolveView

urlpatterns = [
    path('', EmergencyRequestCreateListView.as_view(), name='emergency_list_create'),
    path('<uuid:pk>/', EmergencyRequestDetailView.as_view(), name='emergency_detail'),
    path('<uuid:pk>/resolve/', EmergencyResolveView.as_view(), name='emergency_resolve'),
]
