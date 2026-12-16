// 邮箱注册流程，负责输入检查、后端结果核实和注册后自动登录。
'use client';

import {useState, type FormEvent} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {KeyRound, MessageSquareText} from 'lucide-react';
import {AccessError, AccessSubmit, useAfterSignIn, waitForAccess} from './AccessFeedback';
import {signIn} from 'next-auth/react';
import {apiPost} from '@/lib/frontendApi';
import {useTranslations} from '@/contexts/LocaleContext';
import {accessLink, returnPath} from './accessPath';
import MemberAccess from './MemberAccess';
import MemberPassword from './MemberPassword';
import SocialLoginClient from './SocialLoginClient';
import styles from './MemberAccess.module.css';

const duplicate = 'This email is already registered.';
const invalidEmail = 'Enter a valid email address, like name@example.com.';
const emailRejected = 'We couldn’t accept this email. Check the spelling or sign in if you already have an account.';
const uncertain = 'We couldn’t confirm registration. Try signing in before creating an account again.';

// 区分邮箱已被使用和输入格式问题，避免顾客反复注册已有账号。
function registrationError(reason: unknown) {
    const response = reason as {status?: unknown; httpStatus?: number; message?: unknown; errors?: Record<string, unknown>};
    const fields = response?.errors;
    // 请求太频繁时明确提示等待后再试。
    if (response?.httpStatus === 429 || Number(response?.status) === 429) return 'Too many attempts. Please wait a moment and try again.';
    if (fields?.password || response?.status === 'password') return 'Enter a password with at least 6 characters.';
    if (fields?.name || response?.status === 'name') return 'Enter a nickname to continue.';
    const messages = [fields?.email, response?.message].flat().filter((v): v is string => typeof v === 'string');
    if (fields?.email || response?.status === 'email' || messages.some(v => /e-?mail|邮箱/i.test(v))) {
        // The shop overrides Laravel's default unique message in both locales.
        const taken = /\b(?:has been taken|already (?:been )?(?:taken|registered|used|in use|exists)|validation\.unique)\b|已(?:经)?(?:被)?(?:他人)?(?:注册|使用|存在|占用)/i;
        if (messages.some(v => taken.test(v))) return duplicate;
        const invalid = /must be an? (?:valid )?e-?mail|invalid e-?mail|valid e-?mail address|validation\.(?:email|required)|required|输入错误|不能为空|格式/i;
        if (messages.some(v => invalid.test(v))) return invalidEmail;
        return emailRejected;
    }
    return uncertain;
}

export default function RegisterClient() {
    const {finish} = useAfterSignIn();
    const {t} = useTranslations('ecommerce');
    const params = useSearchParams();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [agree, setAgree] = useState(false);
    const [loading, setLoading] = useState(false);
    const [created, setCreated] = useState(false);
    const [error, setError] = useState('');
    const login = accessLink('/auth/login', params.get('redirect') || params.get('callbackUrl'));
    const passwordLogin = login + (login.includes('?') ? '&' : '?') + 'mode=password';
    const emailError = error === duplicate || error === invalidEmail || error === emailRejected;
    const offerLogin = error === duplicate || error === uncertain || error === emailRejected;

    // 提交期间防止重复点击创建多个账号。
    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (created || loading) return;
        const submittedEmail = email.trim();
        const submittedName = name.trim();
        // 先去除姓名两端空格，避免纯空格姓名通过检查。
        if (!submittedName) {
            setError('Enter a nickname to continue.');
            return;
        }
        const emailField = event.currentTarget.elements.namedItem('email') as HTMLInputElement;
        if (!submittedEmail || !emailField?.validity.valid) {
            setError(invalidEmail);
            return;
        }
        // 密码不符合要求时优先提示，避免无效请求。
        if ([...password].length < 6 || !password.trim()) {
            setError('Enter a password with at least 6 characters.');
            return;
        }
        if (password !== confirmation) {
            setError(t('auth.passwordMismatch'));
            return;
        }
        // 顾客须明确同意条款才能继续。
        if (!agree) {
            setError('Please agree to the terms of service to create your account.');
            return;
        }

        setError('');
        setLoading(true);
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 30000);
        try {
            const result = await apiPost('/auth/register', {name: submittedName, email: submittedEmail, password}, {signal: controller.signal});
            // A successful HTTP response alone doesn't confirm creation of a member.
            const member = result?.data?.user ?? result?.data;
            const failed = [result?.status, result?.code].some(value =>
                Number(value) >= 400 || /^(fail(?:ed|ure)?|error|invalid|denied)$/i.test(String(value)));
            // 核对返回的会员标识和邮箱，避免把空数据或其他账户当成注册成功。
            if (!Number.isSafeInteger(Number(member?.id)) || Number(member.id) < 1 ||
                typeof member.email !== 'string' || member.email.trim().toLowerCase() !== submittedEmail.toLowerCase() ||
                result?.success === false || failed || Object.keys(result?.errors ?? {}).length) {
                throw result;
            }
        } catch (reason) {
            setError(registrationError(reason));
            setLoading(false);
            return;
        } finally {
            window.clearTimeout(timer);
        }
        setCreated(true);
        try {
            const result = await waitForAccess(signIn('sanctum', {
                redirect: false, account: submittedEmail, password, redirectTo: returnPath(),
            }));
            // 区分注册和自动登录的结果，自动登录失败时引导顾客直接登录已创建的账户。
            if (result?.ok && !result.error) {
                finish();
                return;
            }
        } catch {
            // Registration succeeded. Never submit the registration again to retry sign-in.
        }
        setLoading(false);
    }

    return (
        <MemberAccess title="Create account" isNew>
            {created ? (
                <div role="status">
                    <p className={styles.help}>{loading ? 'Signing you in…' : 'Your account is ready. Sign in with your new password to continue.'}</p>
                    {!loading && <div className={styles.links}>
                        <Link href={passwordLogin}>Sign in</Link>
                    </div>}
                </div>
            ) : (
                <>
                    <div className={styles.signupChoices} role="group" aria-label="Other ways to join">
                        <p className={styles.choiceTitle}>No Noodle Box password needed</p>
                        <Link className={styles.smsChoice} href={login}><MessageSquareText size={18} aria-hidden/>SMS code</Link>
                        <SocialLoginClient compact/>
                        <p className={styles.choiceHint}>Use the same sign-in method each time to keep your points and orders together.</p>
                    </div>
                    <div className={styles.divider}>or sign up with email</div>
                    <div className={styles.emailNote} id="email-signup-note">
                        <strong><KeyRound size={17} aria-hidden/>Keep your password safe</strong>
                        <p>We don’t verify your email or send reset links. If you forget your password, you won’t be able to sign in by email.</p>
                    </div>
                    <form className={styles.form} method="post" noValidate onSubmit={handleSubmit}
                          onChange={() => { if (!emailError) setError(''); }}>
                        <div>
                            <label htmlFor="username">{t('user.nickname')}</label>
                            <input id="username" required autoComplete="nickname" value={name}
                                   onChange={event => setName(event.target.value)} />
                        </div>
                        <div>
                            <label htmlFor="email">Email</label>
                            <input id="email" type="email" required autoComplete="email" value={email}
                                   autoCapitalize="none" spellCheck={false} inputMode="email"
                                   aria-invalid={emailError} aria-describedby={emailError ? 'register-error email-signup-note' : 'email-signup-note'}
                                   onChange={event => { setEmail(event.target.value); setError(''); }} />
                        </div>
                        <div className={styles.newPasswords}>
                            <MemberPassword id="password" label="Password" value={password} describedBy="email-signup-note"
                                            minLength={6} newPassword onChange={setPassword}/>
                            <MemberPassword id="confirmPassword" label="Confirm password" value={confirmation}
                                            newPassword onChange={setConfirmation}/>
                        </div>
                        <label className={styles.terms} htmlFor="agree">
                            <input type="checkbox" id="agree" checked={agree} required
                                   onChange={event => setAgree(event.target.checked)}/>
                            <span>I agree to the <a href="/terms-conditions" target="_blank" rel="noopener noreferrer">terms of service</a>.</span>
                        </label>
                        <AccessError message={error} id="register-error">
                            {error === duplicate && <span> Use the same method you used before, including Google if you joined with Google. </span>}
                            {offerLogin && <Link href={passwordLogin}>Sign in with your password →</Link>}
                        </AccessError>
                        <AccessSubmit busy={loading} label="Create account" pending="Creating account…"/>
                    </form>
                    {!offerLogin && <div className={styles.links}>
                        <span>{t('auth.hasAccount')}</span>
                        <Link href={login}>Sign in</Link>
                    </div>}
                </>
            )}
        </MemberAccess>
    );
}
