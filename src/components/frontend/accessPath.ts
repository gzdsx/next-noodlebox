// 检查登录返回地址并生成站内跳转路径，避免认证后跳到非预期位置。
/**
 * Keep old absolute storefront return links useful on local previews.
 * Only ever return a root-relative path, even after URL normalisation.
 */
// 先解析返回地址，再判断是否可以作为站内导航目标。
export function accessPath(value: string | null, base: string, fallback = '/'): string {
    if (!value || /[\u0000-\u001f\u007f\\]/.test(value) || value.startsWith('//')) return fallback;
    try {
        const url = new URL(value, base);
        const site = new URL(base);
        const store = url.origin === 'https://www.noodlebox.ie' || url.origin === 'https://noodlebox.ie';
        // 本地预览兼容本机地址的不同写法。
        const loopback = (host: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(host);
        const localAlias = loopback(site.hostname) && loopback(url.hostname) &&
            url.port === site.port && url.protocol === site.protocol;
        // 拒绝带用户凭据或来源不受支持的地址。
        if (url.username || url.password || (!store && !localAlias && url.origin !== site.origin)) return fallback;
        // 排除认证和接口路径，避免循环跳转或进入非页面地址。
        if (!url.pathname.startsWith('/') || /^\/(?:\/|%2f|%5c|api(?:\/|$)|auth(?:\/|$))/i.test(url.pathname)) return fallback;
        return url.pathname + url.search + url.hash;
    } catch {
        return fallback;
    }
}

// 旧版默认跳转到个人资料的情况改为返回首页。
export function returnPath() {
    const params = new URLSearchParams(window.location.search);
    const path = accessPath(params.get('redirect') || params.get('callbackUrl'), window.location.origin);
    // Older guest account buttons passed the profile as the default destination.
    // Keep an explicit order, basket, checkout or product draft destination intact.
    return /^\/user\/profile\/?(?:[?#]|$)/i.test(path) ? '/' : path;
}

// 在登录与注册之间切换时保留已核实的目标路径。
export function accessLink(route: '/auth/login' | '/auth/register', redirect: string | null) {
    if (!redirect) return route;
    return route + '?redirect=' + encodeURIComponent(redirect);
}
