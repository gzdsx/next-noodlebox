// 处理邮箱或手机号配合密码的登录流程。
'use client';

import {useState, type FormEvent} from 'react';
import {AccessError, AccessSubmit, AccessTimeout, useAfterSignIn, waitForAccess} from './AccessFeedback';
import {signIn} from 'next-auth/react';
import MemberPassword from './MemberPassword';
import {returnPath} from './accessPath';
import styles from './MemberAccess.module.css';

export default function PasswordLoginClient() {
    const {opening, finish} = useAfterSignIn();
    const [account, setAccount] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    // 按顾客选择的账户类型整理登录资料。
    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        // 等待认证或跳转期间阻止重复提交。
        if (loading || opening) return;
        setError('');
        setLoading(true);
        try {
            const result = await waitForAccess(signIn('sanctum', {
                account: account.trim(), password, redirect: false, redirectTo: returnPath(),
            }));
            // 确认密码登录成功后才跳转，失败时保留表单并给出反馈。
            if (result?.ok && !result.error) {
                finish();
            } else if (result?.error === 'AccessDenied' || result?.error === 'CredentialsSignin') {
                setError('Incorrect email, phone number or password. Try again or use an phone code.');
            } else {
                setError('Sign-in is unavailable. Please try again in a moment.');
            }
        } catch (reason) {
            setError(reason instanceof AccessTimeout
                ? 'Sign-in is taking too long. Refresh to check if you’re signed in before retrying.'
                : 'We couldn’t connect. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <form className={styles.form} method="post" onSubmit={handleSubmit} onChange={() => setError('')}>
            <div>
                <label htmlFor="account">Email or phone number</label>
                <input id="account" autoComplete="username" autoCapitalize="none" spellCheck={false}
                       required value={account} onChange={event => setAccount(event.target.value)}/>
            </div>
            <MemberPassword id="password" label="Password" value={password} onChange={setPassword}/>
            <AccessError message={error}/>
            <AccessSubmit busy={loading || opening} label="Sign in" pending={opening ? 'Opening home…' : 'Signing in…'}/>
        </form>
    );
}
