// 会员中心共用导航和内容区，桌面侧栏及手机顶部栏使用同一组入口。
'use client';

import type {ReactNode} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useTranslations} from '@/contexts/LocaleContext';
import {Package, User, Coins} from 'lucide-react';
import {navigateAccountTab} from '@/components/frontend/accountNavigation';
import './account.css';

// 保留订单、积分和资料的独立网址，图标与翻译键按导航顺序配对。
const menuItems = [
    {href: '/user/orders', icon: Package, key: 'orders'},
    {href: '/user/points', icon: Coins, key: 'points'},
    {href: '/user/profile', icon: User, key: 'profile'},
];

export default function UserLayout({children}: {children: ReactNode}) {
    // 按当前路径标出已选栏目，避免把上一页高亮保留下来。
    const pathname = usePathname();
    const {t} = useTranslations('ecommerce');

    // 栏目链接保留正常跳转能力，站内切换由会员导航助手处理。
    return (
        <div className="nb-user">
            <div className="nb-user-frame">
                <nav aria-label={t('user.userCenter')} className="nb-user-nav">
                    {menuItems.map(({key, href, icon: Icon}) => (
                        <Link href={href} key={key} prefetch={false} onNavigate={event => navigateAccountTab(event, href)}
                              aria-current={pathname === href ? 'page' : undefined}>
                            <Icon size={19} aria-hidden="true"/>{t('user.' + key)}
                        </Link>
                    ))}
                </nav>
                <div className="nb-user-page">{children}</div>
            </div>
        </div>
    );
}
