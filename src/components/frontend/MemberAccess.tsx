// 登录和注册共用的会员页面外框，统一标题、配图和入口预加载。
'use client';

import {useEffect, type ReactNode} from 'react';
import {getProviders} from 'next-auth/react';
import {useRouter} from 'next/navigation';
import {returnPath} from './accessPath';
import {Sparkles} from 'lucide-react';
import styles from './MemberAccess.module.css';

type Props = {
    title: string;
    children: ReactNode;
    isNew?: boolean;
};

let previewPrepared = false;

export default function MemberAccess({title, children, isNew = false}: Props) {
    const router = useRouter();
    // 只预热可能使用的登录和返回路径，减少无关请求。
    useEffect(() => {
        // 预取登录后通常访问的首页，减少成功后的等待。
        if (returnPath() === '/') router.prefetch('/');
        // Compile the local NextAuth route while the visitor fills in the form.
        // 本地预览才预热认证服务，已有成功结果时避免重复请求。
        if (process.env.NEXT_PUBLIC_NB_LOCAL !== '1' || previewPrepared) return;
        previewPrepared = true;
        void getProviders().catch(() => { previewPrepared = false; });
    }, [router]);

    return (
        <section className={styles.stage}>
            <div className={styles.ticket}>
                <div className={styles.art} aria-hidden="true">
                    <div className={styles.message}>
                        <span>{isNew ? 'Join the' : 'Back for'}</span>
                        <strong>{isNew ? 'club.' : 'more?'}</strong>
                    </div>
                    <div className={styles.pack}>
                        <span className={styles.orbit}/>
                        <img
                            src="/nb/assets/tv-16099.webp"
                            srcSet="/nb/assets/nbimg-v3-2acdb240e61b9806c55c-144.webp 144w, /nb/assets/nbimg-v3-2acdb240e61b9806c55c-360.webp 360w, /nb/assets/nbimg-v3-2acdb240e61b9806c55c-640.webp 640w, /nb/assets/tv-16099.webp 832w"
                            sizes="(max-width: 799px) clamp(88px, 25vw, 116px), min(32vw, 320px)"
                            alt="" width={832} height={900} decoding="async"
                        />
                        <svg viewBox="0 0 360 280" className={styles.stars} fill="currentColor">
                            <path d="M37 33l5 16 15 6-15 5-5 16-6-16-15-5 15-6zM321 164l4 14 14 5-14 5-4 14-5-14-14-5 14-5zM291 190l6 19 18 7-18 6-6 19-6-19-19-6 19-7z"/>
                            <path d="M302 23l10-20 8 4-15 18zM312 30l22-16 5 8-25 11zM318 39l24-4v7l-24 1z"/>
                        </svg>
                    </div>
                </div>
                <div className={isNew ? [styles.panel, styles.signup].join(' ') : styles.panel}>
                    <p className={styles.eyebrow}><Sparkles size={16} aria-hidden/>Noodle Box Rewards</p>
                    <h1 className={styles.heading}>{title}</h1>
                    {children}
                </div>
            </div>
        </section>
    );
}
