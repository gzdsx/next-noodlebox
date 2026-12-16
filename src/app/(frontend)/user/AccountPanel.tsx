// 会员中心按当前网址切换历史订单、积分和资料面板，通过会话确定当前会员。
'use client';

import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {useSession} from 'next-auth/react';
import {accountTitles, isAccountTab} from '@/components/frontend/accountNavigation';
import OrderHistoryList from '@/components/frontend/OrderHistoryList';
import PointsClient from '@/components/frontend/PointsClient';
import ProfileClient from '@/components/frontend/ProfileClient';

export default function AccountPanel() {
    const path = usePathname();
    const {data: session, status} = useSession();
    // 在会员页内切换时同步更新浏览器标题。
    useEffect(() => {
        if (isAccountTab(path)) document.title = accountTitles[path] + ' - The Best Chinese Takeaway In Drogheda';
    }, [path]);

    // 会话尚未确定时先显示检查提示，访客只显示登录入口。
    if (status === 'loading') return <p role="status">Checking your account…</p>;
    if (!session?.user) return <a href="/auth/login">Sign in to view your account</a>;
    if (!isAccountTab(path)) return null;
    // 以网址和会员编号共同标识面板，切换账号或栏目时清理上一个面板的状态。
    return (
        <div key={path + ':' + session.user.id} className={path === '/user/orders' ? 'nb-user-orders' : undefined}>
            {path === '/user/orders' && <><h1>My Orders</h1><OrderHistoryList/></>}
            {path === '/user/points' && <PointsClient/>}
            {path === '/user/profile' && <ProfileClient session={session}/>}
        </div>
    );
}
