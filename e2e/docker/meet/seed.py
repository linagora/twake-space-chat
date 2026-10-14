# The application ToM uses on Meet (docker/tom/config.yaml `visio`), made at
# each start of the stack: `python manage.py shell < seed.py`. Idempotent.
from core.models import Application, ApplicationScope

SCOPES = [ApplicationScope.ROOMS_CREATE, ApplicationScope.ROOMS_RETRIEVE]
# ponytail: a Meet without the scope of the call tokens (D160) still starts;
# ToM then answers 502 and no call starts (D179). Drop the test once linto-ai/meet #6 is merged
if hasattr(ApplicationScope, "ROOMS_LIVEKIT_TOKEN"):
    SCOPES.append(ApplicationScope.ROOMS_LIVEKIT_TOKEN)
application, created = Application.objects.get_or_create(
    client_id="tom",
    defaults={
        "name": "ToM of the test stack",
        "client_secret": "twake-chat-e2e-meet-client-secret",
        "scopes": SCOPES,
    },
)
if not created and set(application.scopes) != set(SCOPES):
    application.scopes = SCOPES
    application.save(update_fields=["scopes"])
print(f"Meet application tom: {'created' if created else 'exists'}")
