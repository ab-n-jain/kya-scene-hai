export default {
  devIndicators: false,
  poweredByHeader: false,
  experimental: { cpus: 2 },
  // A new video needs a new version in Film.tsx, since devices keep this one.
  headers: async () => [
    {
      source: "/undercover/:name.mp4",
      headers: [
        { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
      ],
    },
  ],
};
