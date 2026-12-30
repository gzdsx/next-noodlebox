// 登录入口在短信、密码和登录帮助之间切换，并保留登录后的返回目标。
'use client';

import {useEffect, useRef, useState} from 'react';
import {useSearchParams} from 'next/navigation';
import Link from 'next/link';
import {KeyRound, MessageSquareText} from 'lucide-react';
import SmsLoginClient from './SmsLoginCilent';
import PasswordLoginClient from './PasswordLoginClient';
import SocialLoginClient from './SocialLoginClient';
import MemberAccess from './MemberAccess';
import {accessLink} from './accessPath';
import styles from './MemberAccess.module.css';

export default function LoginClient() {
    const params = useSearchParams();
    // 明确选择密码模式时才展示密码表单，其他情况默认使用短信。
    const [password, setPassword] = useState(params.get('mode') === 'password');
    const [showHelp, setShowHelp] = useState(false);
    const help = useRef<HTMLElement>(null);
    const smsTab = useRef<HTMLButtonElement>(null);
    // 切换登录方式时一并保留原来的站内返回地址。
    const redirect = params.get('redirect') || params.get('callbackUrl');

    // 打开找回帮助时将提示移入可见区域，方便小屏阅读。
    useEffect(() => {
        if (!showHelp || !help.current) return;
        const {top, bottom} = help.current.getBoundingClientRect();
        const view = window.visualViewport;
        const offset = view?.offsetTop ?? 0;
        if (top < offset + 88 || bottom > offset + (view?.height ?? window.innerHeight) - 96) {
            help.current.scrollIntoView({block: 'nearest', behavior: 'instant'});
        }
    }, [showHelp]);

    // 忘记密码时引导顾客选择已有的登录方式，不在这里执行重置或合并账户。
    function chooseSms() {
        setShowHelp(false);
        setPassword(false);
        smsTab.current?.focus({preventScroll: true});
        smsTab.current?.scrollIntoView({block: 'nearest', behavior: 'instant'});
    }

    return (
        <MemberAccess title="Sign in">
            <div className={styles.tabs} role="group" aria-label="Sign in method">
                <button ref={smsTab} type="button" aria-pressed={!password} onClick={() => {setShowHelp(false); setPassword(false)}}>
                    <MessageSquareText size={17} aria-hidden />Phone code
                </button>
                <button type="button" aria-pressed={password} onClick={() => {setShowHelp(false); setPassword(true)}}>
                    <KeyRound size={17} aria-hidden /> Password
                </button>
            </div>
            {params.get('error') && <p className={styles.error} role="alert">Sign-in didn’t finish. Please try again.</p>}
            <div hidden={password}><SmsLoginClient/></div>
            {password && <PasswordLoginClient/>}
            <div className={styles.links}>
                {password && <button className={styles.link} type="button" aria-expanded={showHelp}
                                     aria-controls="sign-in-help" onClick={() => setShowHelp(open => !open)}>
                    Forgot password?
                </button>}
                <Link href={accessLink('/auth/register', redirect)}>Create account</Link>
            </div>
            <section id="sign-in-help" role="region" aria-label="Sign-in help" ref={help}
                     className={styles.recovery} hidden={!showHelp || !password}>
                <strong>Email password reset is unavailable.</strong>
                <p>Sign in with the phone number linked to your account. Your password will stay the same.</p>
                <button type="button" onClick={chooseSms}>
                    <MessageSquareText size={17} aria-hidden/>Use Phone code
                </button>
                <p>No linked number? <a href="mailto:benson@noodlebox.ie">Contact Noodle Box</a></p>
            </section>
            <SocialLoginClient/>
        </MemberAccess>
    );
}
