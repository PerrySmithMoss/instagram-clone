/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  async headers() {
    const revision = process.env.VERCEL_GIT_COMMIT_SHA;
    const deployment = process.env.VERCEL_URL;
    if (
      !revision ||
      !/^[a-f0-9]{40}$/.test(revision) ||
      !deployment ||
      !/^[a-z0-9-]+\.vercel\.app$/.test(deployment)
    ) {
      return [];
    }
    return ["/", "/about", "/accounts/password/reset"].map((source) => ({
      source,
      headers: [
        { key: "x-app-revision", value: revision },
        { key: "x-app-deployment", value: deployment },
      ],
    }));
  },
};
