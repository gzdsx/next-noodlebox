// 维护会员中心各页面之间的站内切换和浏览器历史。
// Only handle ordinary in-account clicks. Direct URLs, modified clicks and
// navigation into the account area still use Next's original protected routes.
export const accountTitles = {
    '/user/orders': 'My Orders',
    '/user/points': 'Points',
    '/user/profile': 'Profile',
} as const;

// 仅处理订单、积分和资料这几个会员页面。
export function isAccountTab(path: string): path is keyof typeof accountTitles {
    return Object.prototype.hasOwnProperty.call(accountTitles, path);
}

// 只有起点和终点都在会员区时才接管导航。
export function navigateAccountTab(event: {preventDefault(): void}, href: string) {
    const here = window.location.pathname;
    if (!isAccountTab(here) || !isAccountTab(href)) return;
    event.preventDefault();
    // 避免为相同页面重复写入浏览历史。
    if (here === href) return;
    // Next synchronises usePathname and browser history for native pushState.
    window.history.pushState(null, '', href);
    // 切换后回到页面起点。
    if (window.scrollY > 0) window.scrollTo({top: 0, behavior: 'instant'});
}
