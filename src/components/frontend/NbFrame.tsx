// 站内共用页面外框，整合桌面导航、手机菜单、抽奖入口和商家页脚。
'use client';

import type React from 'react';
import Link from 'next/link';
import {useEffect, useRef, useState} from 'react';
import {usePathname, useRouter} from 'next/navigation';
import {canWarm, whenReady} from '@/experience/warmNavigation';
import {signOut, useSession} from 'next-auth/react';
import {DropdownMenu as Menu} from 'radix-ui';
import {
    ArrowUpRight, ChevronDown, Coins, Gift, LogIn, LogOut, Mail, Menu as MenuIcon,
    Package, Phone, Search, ShoppingBag, Soup, UserPlus, UserRound,
} from 'lucide-react';
import {useCategories, useCurrentUser} from '@/contexts/AppContext';
import {useCart} from '@/contexts/CartContext';
import {useLocale} from '@/contexts/LocaleContext';
import {useLottery} from '@/contexts/LotteryContext';
import {LotteryChestArt} from './LotteryChestArt';
import {navigateAccountTab} from './accountNavigation';
import './NbFrame.css';

const logo = '/nb/assets/tv-wordmark.webp';
const about = [
    ['/about-us', 'About us'],
    ['/our-memory', 'Our memory'],
    ['/food-allergies', 'Food allergies'],
];
const social = [
    ['https://www.facebook.com/noodlebox.dao', 'Facebook'],
    ['https://www.instagram.com/noodlebox_drogheda/', 'Instagram'],
    ['https://www.youtube.com/channel/UC5lWEK3xzjWtK0DPerbI_kw?view_as=subscriber', 'YouTube'],
    ['https://www.tiktok.com/@noodleboxdrogheda', 'TikTok'],
];
const apps = [
    ['https://apps.apple.com/en/app/id6630383406?l=zh&ls=1', 'App for iOS'],
    ['https://play.google.com/store/apps/details?id=ie.noodlebox.app', 'App for Android'],
];

// 菜单面板集中处理站内各入口。
function MenuPanel({children}: {children: React.ReactNode}) {
    return (
        <Menu.Portal>
            <Menu.Content className="nbf-pop" sideOffset={10} align="end" collisionPadding={10}>
                {children}
            </Menu.Content>
        </Menu.Portal>
    );
}

function MenuLink({href, children}: {href: string; children: React.ReactNode}) {
    return <Menu.Item asChild><Link prefetch={false} href={href}
                                   onNavigate={event => navigateAccountTab(event, href)}>{children}</Link></Menu.Item>;
}

// 按当前会话决定显示会员入口还是登录入口。
function Account({login, authenticated}: {login: string; authenticated: boolean}) {
    if (authenticated) return (
        <Link prefetch={false} href="/user/orders" className="nbf-icon" aria-label="My account" data-member="true"
              onNavigate={event => navigateAccountTab(event, '/user/orders')}>
            <UserRound size={21}/>
        </Link>
    );
    return (
        <Menu.Root>
            <Menu.Trigger className="nbf-icon" aria-label="My account" data-member={authenticated}>
                <UserRound size={21}/>
            </Menu.Trigger>
            <MenuPanel>
                <MenuLink href={login}><LogIn/>Log in</MenuLink>
                <MenuLink href="/auth/register"><UserPlus/>Register</MenuLink>
            </MenuPanel>
        </Menu.Root>
    );
}

function Navigation({authenticated}: {authenticated: boolean}) {
    const categories = useCategories();
    const currentUser = useCurrentUser();
    const {locale, setLocale} = useLocale();
    return (
        <Menu.Root>
            <Menu.Trigger className="nbf-icon" aria-label="Navigation">
                <MenuIcon size={22}/>
            </Menu.Trigger>
            <MenuPanel>
                <MenuLink href="/">Home</MenuLink>
                <MenuLink href="/shop"><Soup/>Full menu</MenuLink>
                <MenuLink href="/points-mall"><Gift/>Points Mall</MenuLink>
                {authenticated && <>
                    <Menu.Separator/>
                    <Menu.Label>{currentUser.name || 'My account'}</Menu.Label>
                    <MenuLink href="/user/orders"><Package/>My orders</MenuLink>
                    <MenuLink href="/user/points"><Coins/>My points</MenuLink>
                    <MenuLink href="/user/profile"><UserRound/>Profile</MenuLink>
                    <Menu.Item onSelect={() => {void signOut({redirectTo: '/'});}}><LogOut/>Log out</Menu.Item>
                </>}
                <Menu.Separator/>
                {about.map(([href, label]) => <MenuLink href={href} key={href}>{label}</MenuLink>)}
                <Menu.Item onSelect={() => setLocale(locale === 'zh' ? 'en' : 'zh')}>
                    {locale === 'zh' ? 'English' : '中文'}
                </Menu.Item>
                {categories?.length > 0 && <>
                    <Menu.Separator/>
                    <Menu.Label>Food menu</Menu.Label>
                    {categories.map(cat => <MenuLink key={cat.id} href={'/category/' + encodeURIComponent(cat.slug)}>{cat.name}</MenuLink>)}
                </>}
            </MenuPanel>
        </Menu.Root>
    );
}

// 顶部和手机底部导航共用同一组购物车与会员状态。
function Bars({path}: {path: string}) {
    const {status} = useSession();
    const router = useRouter();
    const [ready, setReady] = useState(false);
    const lastIntent = useRef('');
    // 会员、购物车等页面的菜单链接延后预载，省流量模式仍可直接点击。
    useEffect(() => whenReady([() => setReady(true)]), []);
    const prefetch = ready && canWarm() ? null : false;
    function pressMine() {
        const next = authenticated ? '/user/orders' : login;
        if (status === 'loading' || path === next || !canWarm(true) || lastIntent.current === next) return;
        lastIntent.current = next;
        router.prefetch(next);
    }
    const {points} = useCurrentUser();
    const {totalItems} = useCart();
    const lottery = useLottery();
    const authenticated = status === 'authenticated';
    // 从购物车或结账进入登录时保留返回位置。
    const login = path === '/cart' || path === '/checkout' ? '/auth/login?redirect=' + encodeURIComponent(path) : '/auth/login';
    const balance = authenticated && points != null && points !== '' && Number.isFinite(Number(points))
        ? Number(points).toLocaleString('en-IE') : null;
    const count = totalItems > 0 && <span className="nbf-count">{totalItems}</span>;
    // 只向已登录的顾客显示可用积分。
    const lucky = (
        <button type="button" className="nbf-lucky" onClick={lottery.open} aria-haspopup="dialog">
            <LotteryChestArt/>
            <span>Lucky Draw</span>
            {balance != null && <span className="nbf-balance" aria-label={balance + ' points'}>{balance} pts</span>}
        </button>
    );

    return (
        <>
            <header className="nbf-head">
                <div className="nbf-row">
                    <Link prefetch={prefetch} href="/" className="nbf-brand" aria-label="Noodle Box home">
                        <img src={logo} alt="Noodle Box" width="620" height="131"/>
                    </Link>
                    <nav className="nbf-nav" aria-label="Main navigation">
                        <Link prefetch={prefetch} href="/">Home</Link>
                        <Link prefetch={prefetch} href="/shop">Menu</Link>
                        <Link prefetch={prefetch} href="/points-mall">Points Mall</Link>
                        <Menu.Root>
                            <Menu.Trigger>About us<ChevronDown size={16}/></Menu.Trigger>
                            <MenuPanel>{about.map(([href, label]) => <MenuLink href={href} key={href}>{label}</MenuLink>)}</MenuPanel>
                        </Menu.Root>
                    </nav>
                    <div className="nbf-actions">
                        {lucky}
                        <Link prefetch={prefetch} href="/search" aria-label="Search menu" className="nbf-icon nbf-find"><Search size={20}/></Link>
                        <Account authenticated={authenticated} login={login}/>
                        <Link prefetch={prefetch} href="/cart" className="nbf-cart" aria-label={totalItems ? 'Cart, ' + totalItems + ' items' : 'Cart'}>
                            <ShoppingBag size={20}/><span>Cart</span>{count}
                        </Link>
                        <Navigation authenticated={authenticated}/>
                    </div>
                </div>
            </header>
            <nav className="nbf-dock" aria-label="Quick access">
                <Link prefetch={prefetch} href="/cart" aria-current={path === '/cart' ? 'page' : undefined}><ShoppingBag/>Cart{count}</Link>
                {lucky}
                <Link prefetch={prefetch} href="/shop"><Soup/>Menus</Link>
                <Link prefetch={prefetch} href="/points-mall"><Coins/>Points Mall</Link>
                <Link href={authenticated ? '/user/orders' : login} prefetch={false} onPointerDown={pressMine} onFocus={pressMine}
                      onNavigate={event => { if (authenticated) navigateAccountTab(event, '/user/orders'); }}
                      aria-current={path.startsWith('/user/') || path.startsWith('/auth/') ? 'page' : undefined}>
                    <UserRound/>Mine
                </Link>
            </nav>
        </>
    );
}

// 统一维护页脚中的联系信息和站内链接。
function Footer() {
    return (
        <footer className="nbf-foot">
            <div className="nbf-columns">
                <div>
                    <img className="nbf-logo" src={logo} alt="Noodle Box" loading="lazy" width="620" height="131"/>
                    <address>39 West St<br/>Drogheda, Co. Louth, A92 XRX9</address>
                    <a href="tel:0419845775"><Phone/>041 984 5775</a>
                    <a href="mailto:benson@noodlebox.ie"><Mail/>benson@noodlebox.ie</a>
                </div>
                <div>
                    <h2>Noodle Box</h2>
                    <Link href="/delivery-areas" prefetch={false}>Delivery areas</Link>
                    <Link href="/about-us" prefetch={false}>About us</Link>
                    <Link href="/privacy" prefetch={false}>Privacy</Link>
                    <Link href="/terms-conditions" prefetch={false}>Terms &amp; conditions</Link>
                </div>
                <div>
                    <h2>Get the app</h2>
                    {apps.map(([url, label]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight/></a>)}
                </div>
                <div>
                    <h2>Follow us</h2>
                    {social.map(([url, label]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight/></a>)}
                </div>
            </div>
            <div className="nbf-signoff">
                <span>© {new Date().getFullYear()} Noodle Box · Drogheda</span>
                <img src="/nb/assets/gys-111-600x76.avif" alt="Our providers" loading="lazy" width="600" height="76"/>
            </div>
        </footer>
    );
}

export default function NbFrame({children}: {children: React.ReactNode}) {
    const path = usePathname() || '/';
    // 已有专用导航的页面跳过重复外框，避免菜单出现两次。
    if (/^\/(?:$|(?:shop|search|points-mall)\/?$|(?:category|product)\/)/.test(path)) {
        return <>{children}</>;
    }

    const light = /^\/(?:auth|user|cart|checkout)(?:\/|$)/.test(path);
    return (
        <div className="nbf-shell">
            <Bars path={path}/>
            <main className={light ? 'nbf-main' : 'nbf-main nbf-legacy'}>{children}</main>
            <Footer/>
        </div>
    );
}
