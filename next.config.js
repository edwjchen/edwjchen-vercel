/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      // Practice log PWA lives as static files in public/practice-log/
      { source: '/practice-log', destination: '/practice-log/index.html', permanent: false },
    ]
  },
}

module.exports = nextConfig
