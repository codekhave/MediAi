from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from apps.users.files import serve as serve_private_file

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/auth/', include('apps.users.urls')),
    path('api/ai/', include('apps.ai_engine.urls')),
    path('api/appointments/', include('apps.appointments.urls')),
    path('api/chat/', include('apps.chat.urls')),
    path('api/documents/', include('apps.documents.urls')),
    path('api/emergency/', include('apps.emergency.urls')),
    path('api/notifications/', include('apps.notifications.urls')),
    path('api/community/', include('apps.community.urls')),
    path('api/files/<str:token>/', serve_private_file, name='private_file'),
]

# Patient files and chat attachments are never served from /media/: only through signed links (apps/users/files.py).
# Public community media (videos, images) is served here in development; in production use object storage.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL + 'community_videos/', document_root=settings.MEDIA_ROOT + '/community_videos')
