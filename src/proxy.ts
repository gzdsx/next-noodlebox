// 按登录状态处理会员中心、登录注册和结账页面的访问与回跳。
import {auth} from "@/auth"
import {NextResponse} from "next/server"

export default auth((req) => {
    const isLoggedIn = !!req.auth;
    const {nextUrl} = req;

    const isCheckoutRoute = nextUrl.pathname.startsWith("/checkout");
    const isAuthRoute = nextUrl.pathname.startsWith("/user");
    // 已登录会员再次访问登录或注册入口时直接返回首页。
    if (isLoggedIn && /^\/auth\/(?:login|register)\/?$/.test(nextUrl.pathname)) {
        return NextResponse.redirect(new URL('/', nextUrl));
    }

    // 1. 如果没登录且试图访问受限页面
    // 访客进入会员中心或结账时先引导登录，保留原网址和查询参数。
    if (!isLoggedIn && (isAuthRoute || isCheckoutRoute) && !nextUrl.pathname.startsWith("/auth/login")) {
        const loginUrl = new URL("/auth/login", nextUrl);
        loginUrl.searchParams.set("redirect", nextUrl.href);
        return NextResponse.redirect(loginUrl);
    }

    return NextResponse.next();
})

// 只拦截指定的页面路径，公开菜单等页面沿用正常访问流程。
export const config = {
    matcher: ["/user/:path*", "/auth/:path*", "/checkout"],
}
