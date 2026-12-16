// 登录和注册共用的等待提示、错误定位和成功跳转逻辑。
'use client';

import {useEffect, useRef, useState, useTransition, type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {returnPath} from './accessPath';
import {ArrowRight, CircleAlert, LoaderCircle} from 'lucide-react';
import styles from './MemberAccess.module.css';

export class AccessTimeout extends Error {}

export function useAfterSignIn() {
    const router = useRouter();
    const [opening, startTransition] = useTransition();
    // 登录成功默认返回首页。受保护的页面按目标路径重新加载，让页面读到新会话。
    function finish() {
        const path = returnPath();
        if (path === '/') {
            // signIn({redirect:false}) has finished refreshing the session. Reuse
            // the app shell and keep the sign-in form out of the Back history.
            startTransition(() => router.replace('/'));
        } else {
            // Protected pages and saved product drafts need fresh server state.
            window.location.replace(path);
        }
    }
    return {opening, finish};
}

// NextAuth signIn and SMS actions have no AbortSignal parameter. Stop waiting
// without retrying a submission or navigating on a late result.
// 等待超时只解除界面等待，不会自动重发请求或取消已送出的认证。
export async function waitForAccess<T>(request: Promise<T>): Promise<T> {
    let timer: number | undefined;
    try {
        return await Promise.race([request, new Promise<never>((_, reject) => {
            timer = window.setTimeout(() => reject(new AccessTimeout()), 30000);
        })]);
    } finally {
        window.clearTimeout(timer);
    }
}

export function AccessError({message, children, id}: {message: string; children?: ReactNode; id?: string}) {
    const ref = useRef<HTMLDivElement>(null);
    // 根据手机软键盘占用后的可见区域，把错误提示滚动到用户眼前。
    useEffect(() => {
        const node = ref.current;
        if (!node || !message) return;
        const {top, bottom, width} = node.getBoundingClientRect();
        const view = window.visualViewport;
        const offset = view?.offsetTop ?? 0;
        if (width && (top < offset + 88 || bottom > offset + (view?.height ?? window.innerHeight) - 96)) {
            node.scrollIntoView({block: 'center', behavior: 'instant'});
        }
    }, [message]);
    if (!message) return null;
    return (
        <div ref={ref} id={id} role="alert" className={styles.notice}>
            <CircleAlert size={19} aria-hidden/>
            <div><span>{message}</span>{children}</div>
        </div>
    );
}

export function AccessSubmit({busy, label, pending, disabled = false}: {
    busy: boolean; label: string; pending: string; disabled?: boolean;
}) {
    const [slow, setSlow] = useState(false);
    // 请求超过三秒时显示较慢提示，避免用户误以为没有响应。
    useEffect(() => {
        if (!busy) { setSlow(false); return; }
        const timer = window.setTimeout(() => setSlow(true), 3000);
        return () => window.clearTimeout(timer);
    }, [busy]);
    return (
        <button type="submit" className={styles.primary} disabled={disabled || busy} aria-busy={busy}>
            {busy && <LoaderCircle size={19} className={styles.spin} aria-hidden/>}
            <span aria-live="polite">{busy ? (slow ? 'Still working…' : pending) : label}</span>
            {!busy && <ArrowRight size={20} aria-hidden/>}
        </button>
    );
}
