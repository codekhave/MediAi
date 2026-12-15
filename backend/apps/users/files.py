"""Private files. Patient documents and chat attachments are never public: the API hands out a signed link that
works for 10 minutes, and only to someone already allowed to see the file."""
from __future__ import annotations

import mimetypes

from django.core import signing
from django.http import FileResponse, Http404

SALT = 'vigil.files'
MAX_AGE = 10 * 60


def signed_url(request, kind: str, pk) -> str:
    token = signing.dumps({'k': kind, 'id': str(pk)}, salt=SALT)
    path = f'/api/files/{token}/'
    return request.build_absolute_uri(path) if request is not None else path


def serve(request, token: str):
    try:
        data = signing.loads(token, salt=SALT, max_age=MAX_AGE)
    except signing.BadSignature:
        raise Http404('This link has expired. Open the file again from the app.')
    if data.get('k') == 'document':
        from apps.documents.models import MedicalDocument
        obj = MedicalDocument.objects.filter(id=data['id']).first()
    elif data.get('k') == 'credential':
        from django.core.files.storage import default_storage
        from apps.users.models import DoctorDocument
        doc = DoctorDocument.objects.filter(id=data['id']).first()
        if doc is None or not doc.file_url.startswith('private:'):
            raise Http404('File not found.')
        path = doc.file_url[len('private:'):]
        name = path.rsplit('/', 1)[-1]
        kind = mimetypes.guess_type(name)[0] or 'application/octet-stream'
        resp = FileResponse(default_storage.open(path, 'rb'), content_type=kind, filename=name)
        resp['Cache-Control'] = 'private, no-store'
        return resp
    elif data.get('k') == 'message':
        from apps.chat.models import Message
        obj = Message.objects.filter(id=data['id']).first()
    else:
        obj = None
    if obj is None or not obj.file:
        raise Http404('File not found.')
    name = obj.file.name.rsplit('/', 1)[-1]
    kind = mimetypes.guess_type(name)[0] or 'application/octet-stream'
    resp = FileResponse(obj.file.open('rb'), content_type=kind, filename=name)
    resp['Cache-Control'] = 'private, no-store'
    resp['X-Content-Type-Options'] = 'nosniff'
    return resp
