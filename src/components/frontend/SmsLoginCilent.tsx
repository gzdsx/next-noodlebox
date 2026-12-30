// 手机短信登录入口，负责验证码发送、重发等待和登录反馈。
'use client';

import {useEffect, useState, type FormEvent} from 'react';
import {AccessError, AccessSubmit, AccessTimeout, useAfterSignIn, waitForAccess} from './AccessFeedback';
import {signIn} from 'next-auth/react';
import {sendSmsCode} from '@/actions/sms';
import {returnPath} from './accessPath';
import styles from './MemberAccess.module.css';

export default function SmsLoginClient() {
    const {opening, finish} = useAfterSignIn();
    const [iddcode, setIddcode] = useState('353');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [code, setCode] = useState('');
    const [countdown, setCountdown] = useState(0);
    const [loading, setLoading] = useState<'send' | 'login' | null>(null);
    const [error, setError] = useState('');

    // 等待期内限制重复发送短信。
    useEffect(() => {
        if (countdown < 1) return;
        const timer = window.setTimeout(() => setCountdown(seconds => Math.max(0, seconds - 1)), 1000);
        return () => window.clearTimeout(timer);
    }, [countdown]);

    // 登录验证码通过短信登录接口申请。
    async function handleSendCode() {
        if (loading || countdown) return;
        if (!phoneNumber.trim()) {
            setError('Please enter your phone number.');
            return;
        }
        setLoading('send');
        setError('');
        try {
            await waitForAccess(sendSmsCode(iddcode, phoneNumber));
            setCountdown(120);
        } catch (reason) {
            setError(reason instanceof AccessTimeout
                ? 'We couldn’t confirm delivery. Check WhatsApp and your texts before requesting another code. '
                : 'We couldn’t send your code. Check your number and try again.');
        } finally {
            setLoading(null);
        }
    }

    // 短信登录按认证接口提交验证码，与结账手机核验使用各自的参数。
    async function handleLogin(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        // 认证或跳转过程中避免重复提交。
        if (!phoneNumber || !code || loading || opening) return;
        setLoading('login');
        setError('');
        try {
            const result = await waitForAccess(signIn('sms', {
                iddcode,
                phone_number: phoneNumber,
                code,
                redirect: false,
                redirectTo: returnPath(),
            }));
            // 收到登录成功结果后再返回目标页面。
            if (result?.ok && !result.error) {
                finish();
            } else if (result?.error === 'AccessDenied' || result?.error === 'CredentialsSignin') {
                setError('Check your phone number and code. If the code has expired, request a new one.');
            } else {
                setError('Phone sign-in is unavailable. Please try again in a moment.');
            }
        } catch (reason) {
            setError(reason instanceof AccessTimeout
                ? 'Sign-in is taking too long. Refresh to check if you’re signed in before retrying.'
                : 'We couldn’t connect. Check your connection and try again.');
        } finally {
            setLoading(null);
        }
    }

    return (
        <form className={styles.form} method="post" onSubmit={handleLogin} onChange={() => setError('')}>
            <div>
                <label htmlFor="phone_number">Phone number</label>
                <div className={styles.group}>
                    <select aria-label="Country calling code" autoComplete="tel-country-code" value={iddcode}
                            onChange={event => setIddcode(event.target.value)}>
                        <option value="353">+353</option>
                        <option value="44">+44</option>
                        <option value="86">+86</option>
                    </select>
                    <input type="tel" id="phone_number" autoComplete="tel-national" required
                           value={phoneNumber} onChange={event => setPhoneNumber(event.target.value)} />
                </div>
            </div>
            <div>
                <label htmlFor="code">Verification code</label>
                <div className={styles.group}>
                    <input id="code" type="text" inputMode="numeric" autoComplete="one-time-code"
                           maxLength={6} required value={code} onChange={event => setCode(event.target.value)}/>
                    <button type="button" onClick={handleSendCode} disabled={countdown > 0 || !!loading || opening}>
                        {countdown > 0 ? countdown + 's' : loading === 'send' ? 'Sending…' : 'Get code'}
                    </button>
                </div>
            </div>
            {countdown > 0 && !error && <p className={styles.help} role="status">Check your texts or WhatsApp for your code.</p>}
            <AccessError message={error}/>
            <AccessSubmit busy={loading === 'login' || opening} disabled={loading === 'send'} label="Sign in"
                          pending={opening ? 'Opening home…' : 'Signing in…'}/>
        </form>
    );
}
