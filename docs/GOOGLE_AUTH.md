# Veilnote Google Authentication Setup (PKCE + OIDC)

Veilnote uses server-side **OAuth 2.0 Authorization Code + PKCE + OpenID Connect** with zero external client scripts (preserving strict CSP and zero-CDN rules).

## 1. Google Cloud Console Setup

1. Open Google Cloud Console -> **APIs & Services -> OAuth consent screen**.
2. Choose **External** (or Internal), set App Name to **Veilnote**, and add scopes **`openid`**, **`email`**, **`profile`** only.
3. Go to **Credentials -> Create Credentials -> OAuth client ID -> Web application**.
4. Add **Authorized redirect URIs**:
   - Local: `http://localhost:8000/api/auth/google/callback`
   - Production: `https://your-domain.com/api/auth/google/callback`

## 2. Environment Variables (`.env`)

```env
GOOGLE_AUTH_ENABLED=true
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=https://your-domain.com/api/auth/google/callback
```

Set `GOOGLE_AUTH_ENABLED=false` to disable Google login instantly without affecting email/password accounts.

## 3. Account Linking & Security Model

- **Immutable `sub` matching:** Returning Google users match on `(provider='google', provider_user_id=sub)` so changing a Google email never breaks access.
- **Email-match linking:** If an existing Veilnote account has a **verified** email matching Google's verified email, Google is linked automatically. If the existing password account has **never verified email**, Veilnote requires one-time email verification before linking to prevent pre-registration takeover.
- **Last-method guard:** A Google-only account cannot unlink Google until a password is set via **Settings -> Account -> Sign-in methods**.
- **Standalone PWA behavior:** On iOS/Android standalone PWAs, OAuth opens in the system browser; on callback, the session cookie is set and the user can tap "Return to Veilnote" if the OS does not auto-switch back.
