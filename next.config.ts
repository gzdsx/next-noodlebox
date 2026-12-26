// 区分本机预览和正式部署的 Next.js 构建方式，并为两种手机系统的应用关联文件设置 JSON 响应类型。
import type {NextConfig} from 'next';

// 本机用 Next 启动编译结果，正式构建保留原来的独立部署产物。
const nextConfig: NextConfig = {
    reactStrictMode: false,
    // Local optimized previews use next start. Keep the existing deployment format.
    // output: process.env.NEXT_PUBLIC_NB_LOCAL==='1' ? undefined : 'standalone',
    devIndicators: false,
    htmlLimitedBots: /.*/,
    turbopack: {root: process.cwd()},
    async headers() {
        return [
            { source: '/.well-known/apple-app-site-association', headers: [{ key:'Content-Type', value:'application/json' }] },
            { source: '/.well-known/assetlinks.json', headers: [{ key:'Content-Type', value:'application/json' }] },
        ];
    },
    async rewrites() {
        return [];
    },
};

export default nextConfig;
