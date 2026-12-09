
export default {
  async fetch(request, env) {
    try {
      const raw = env.FIREBASE_SERVICE_ACCOUNT;
      const account = typeof raw === "string"
        ? JSON.parse(raw)
        : raw;

      const encode = (value) =>
        btoa(value)
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");

      const now = Math.floor(Date.now() / 1000);

      const header = encode(JSON.stringify({
        alg: "RS256",
        typ: "JWT"
      }));

      const payload = encode(JSON.stringify({
        iss: account.client_email,
        scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600
      }));

      const pem = account.private_key
        .replace(/-----BEGIN PRIVATE KEY-----/g, "")
        .replace(/-----END PRIVATE KEY-----/g, "")
        .replace(/\s/g, "");

      const key = await crypto.subtle.importKey(
        "pkcs8",
        Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
        {
          name: "RSASSA-PKCS1-v1_5",
          hash: "SHA-256"
        },
        false,
        ["sign"]
      );

      const unsigned = header + "." + payload;

      const signature = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        key,
        new TextEncoder().encode(unsigned)
      );

      const jwt = unsigned + "." + encode(
        String.fromCharCode(...new Uint8Array(signature))
      );

      const response = await fetch(
        "https://oauth2.googleapis.com/token",
        {
          method: "POST",
          body: new URLSearchParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion: jwt
          })
        }
      );

      const result = await response.json();

      if (!response.ok || !result.access_token) {
        return new Response(
          "Firebase authorization error",
          { status: 500 }
        );
      }

      return new Response("Firebase authorization OK");

    } catch (error) {
      return new Response(
        "Firebase connection error",
        { status: 500 }
      );
    }
  }
};
