// First Cloudflare deployment
export default {
  async fetch(request, env) {
    try {
      const account = JSON.parse(
        env.FIREBASE_SERVICE_ACCOUNT
      );

      if (
        !account.project_id ||
        !account.client_email ||
        !account.private_key
      ) {
        throw new Error("Invalid configuration");
      }

      return new Response(
        "Firebase configuration OK"
      );

    } catch (error) {
      return new Response(
        "Firebase configuration error",
        { status: 500 }
      );
    }
  }
};
