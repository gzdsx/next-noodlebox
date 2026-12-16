// 第三方登录入口，根据运行环境和当前请求状态控制可用性。
'use client';

import {useState} from 'react';
import {signIn} from 'next-auth/react';
import {returnPath} from './accessPath';
import styles from './MemberAccess.module.css';

const localOnly = process.env.NEXT_PUBLIC_NB_LOCAL === '1' && process.env.NEXT_PUBLIC_GOOGLE_READY !== '1';

// 先判断当前是否处于仅本地预览的环境。
export default function SocialLoginClient({compact = false}: {compact?: boolean}) {
    const [pending, setPending] = useState(false);
    const [failed, setFailed] = useState(false);

    // 发起外部登录前检查当前入口是否可用。
    async function handleSocialLogin() {
        // 跳转期间防止连续点击发起多次授权。
        if (localOnly || pending) return;
        setPending(true);
        setFailed(false);
        try {
            await signIn('google', {redirect: true, redirectTo: returnPath()});
        } catch {
            setFailed(true);
        } finally {
            setPending(false);
        }
    }

    return (
        <div className={compact ? styles.googleChoice : undefined}>
            {!compact && <div className={styles.divider}>or</div>}
            <button type="button" className={styles.social} onClick={handleSocialLogin}
                    aria-label={compact && !pending ? 'Sign in with Google' : undefined}
                    disabled={localOnly || pending} aria-describedby={localOnly ? 'google-info' : undefined}>
                <svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24">
                        <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        />
                        <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        />
                    </svg>
                {pending ? 'Opening Google…' : compact ? 'Google' : 'Sign in with Google'}
            </button>
            {localOnly && <p className={styles.help} id="google-info">{compact ? 'Google sign-in is off in this local preview.' : 'Google sign-in isn’t configured for this local preview.'}</p>}
            {failed && <p className={styles.error} role="alert">Google sign-in couldn’t open. Please try again.</p>}
        </div>
    );
}
