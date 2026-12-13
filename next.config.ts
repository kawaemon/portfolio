import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    allowedDevOrigins: ["172.26.3.33"],
    turbopack: {
        rules: {
            "*.css": {
                loaders: ["@tailwindcss/turbopack"],
            },
        },
    },
};

export default nextConfig;
