
export default {
  async fetch(request, env) {
    const raw = env.FIREBASE_SERVICE_ACCOUNT;

    if (!raw) {
      return new Response("ERROR: Secret missing");
    }

    let account;

    try {
      account = JSON.parse(raw);
    } catch {
      return new Response("ERROR: Invalid JSON");
    }

    if (!account?.project_id) {
      return new Response("ERROR: project_id missing");
    }

    if (!account.client_email) {
      return new Response("ERROR: client_email missing");
    }

    if (!account.private_key) {
      return new Response("ERROR: private_key missing");
    }

    return new Response("Firebase configuration OK");
  }
};
