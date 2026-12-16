// 记录顾客的 Cookie 选择，并支持从隐私入口重新打开设置。
'use client';

import {Button} from "@/components/ui/button";
import {useEffect, useState} from "react";

const CookieClient = () => {
    const [visible, setVisible] = useState(false);

    // 只认可已保存的明确选择，首次访问或状态无效时重新询问。
    useEffect(() => {
        let value: string | null = null;
        try { value = localStorage.getItem('accepted-cookies'); } catch { /* Private browsing. */ }
        setVisible(value !== 'yes' && value !== 'no');
        // 监听站内隐私设置事件，方便随时重新选择。
        const manage = ()=>setVisible(true);
        window.addEventListener('nb:privacy',manage);
        return ()=>window.removeEventListener('nb:privacy',manage);
    }, []);


    // 用户决定后收起提示并同步统计工具的同意状态。
    if (!visible) return null;

    return (
        <div className="nb-cookie" role="region" aria-label="Cookie choices">
            <div className={'text-center p-4'}>
                We use essential cookies for your account and cart. Allow analytics and advertising cookies too? See our
                <a href="/privacy" target="_blank" className={'text-cyan-600 hover:text-cyan-500 hover:underline'}>Cookie
                    Policy</a>.
            </div>
            <div className={'flex items-center justify-center gap-4'}>
                <Button
                    className={'bg-cyan-500 hover:bg-cyan-600'}
                    onClick={() => {
                        try {localStorage.setItem('accepted-cookies', 'yes')} catch {}
                        // Google Ads consent (2026-12-09): ad cookies are allowed only after this click.
                        // The default (denied) is set with the Google tag in app/(frontend)/layout.tsx.
                        (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag?.('consent', 'update', {
                            ad_storage: 'granted',
                            ad_user_data: 'granted',
                            ad_personalization: 'granted',
                            analytics_storage: 'granted',
                        });
                        setVisible(false);
                    }}
                >Accept all cookies</Button>
                <Button onClick={() => {
                    try {localStorage.setItem('accepted-cookies', 'no')} catch {}
                    (window as any).gtag?.('consent','update',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});
                    setVisible(false);
                }}>Reject all cookies</Button>
            </div>
        </div>
    );
};

export default CookieClient;
