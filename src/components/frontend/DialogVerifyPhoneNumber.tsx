// 处理结账时的手机号短信验证。顾客主动取码，验证成功后返回结账页，仍需顾客重新确认付款。
'use client'

import React, {useEffect, useRef, useState} from "react";
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription} from "@/components/ui/dialog";
import {apiPost} from '@/lib/frontendApi';
import {Button} from "@/components/ui/button";
import {ButtonGroup} from "@/components/ui/button-group";
import {Input} from "@/components/ui/input";

type Action = 'send' | 'verify';

// 区分请求过多、发送失败、验证码无效与网络异常，避免把网关原始响应显示给顾客。
function failureMessage(action: Action, reason: unknown) {
    // frontendApi rejects HTTP failures with a plain object. Never show raw gateway errors.
    const {status, code, message} = (reason ?? {}) as {status?: unknown; code?: unknown; message?: unknown};
    if (Number(status) === 429 || Number(code) === 429) return 'Too many attempts. Please wait a moment and try again.';
    if (action === 'send') return 'We couldn’t send a code. Check your phone number and try again.';
    if (status === 'FAIL' || Number(status) === 422 || Number(code) === 422 ||
        (typeof message === 'string' && /incorrect|invalid code|expired/i.test(message))) {
        return 'That code didn’t work. Check the latest text message and try again.';
    }
    return 'We couldn’t verify your phone right now. Please try again.';
}

export default function DialogVerifyPhoneNumber({iddCode, phoneNumber, onSuccess, onClose}: {
    iddCode: string;
    phoneNumber: string;
    onSuccess: () => void;
    onClose: () => void;
}) {
    // 仅去除输入空白，保留本地号码前导零和独立国家区号，沿用现有接口约定。
    const country = iddCode.replace(/\s+/g, '');
    const number = phoneNumber.replace(/\s+/g, '');
    const [vercode, setVercode] = useState('');
    const [pending, setPending] = useState<Action | null>(null);
    const [error, setError] = useState('');
    const [remaining, setRemaining] = useState(0);
    const [sent, setSent] = useState(false);
    const active = useRef<AbortController | null>(null);
    const retryAt = useRef(0);
    const input = useRef<HTMLInputElement>(null);

    // 关闭弹窗后取消进行中的请求，避免旧号码的响应影响后续验证。
    useEffect(() => () => active.current?.abort(), []);

    // Use real elapsed time when a phone returns from the Messages app.
    const coolingDown = remaining > 0;
    // 用实际截止时间计算剩余秒数，手机切到短信应用后再回来仍能显示正确的重发时间。
    useEffect(() => {
        if (!coolingDown) return;
        const tick = () => setRemaining(Math.max(0, Math.ceil((retryAt.current - Date.now()) / 1000)));
        const timer = window.setInterval(tick, 1000);
        return () => window.clearInterval(timer);
    }, [coolingDown]);

    async function request(action: Action) {
        const sending = action === 'send';
        // 发送和校验共用一个进行中标记，防止连点或回车重复请求，发送还须遵守冷却时间。
        if (active.current || (sending && Date.now() < retryAt.current)) return;
        if (!/^\d+$/.test(country) || !/^\d+$/.test(number)) {
            setError('Close this window and check your phone number.');
            return;
        }
        // 验证码按六位数字字符串校验，避免数字转换丢失开头的零。
        if (!sending && !/^\d{6}$/.test(vercode)) {
            setError('Enter the six digits from your text message.');
            return;
        }
        const controller = new AbortController();
        active.current = controller;
        setPending(action);
        setError('');
        // 网络超时并不代表短信没有发出，提醒顾客先查看手机再申请下一条。
        const timer = window.setTimeout(() => {
            if (controller.signal.aborted) return;
            controller.abort();
            active.current = null;
            setPending(null);
            setError(sending ? 'The request timed out. Check your texts before requesting another code.'
                : 'Verification timed out. Please try again.');
        }, 20000);
        controller.signal.addEventListener('abort', () => window.clearTimeout(timer), {once: true});

        try {
            // 取码和验证分别调用原接口，只有验证请求才需要携带顾客输入的验证码。
            const response = await apiPost(sending ? '/captcha/sms' : '/my/phones/verify', {
                iddcode: country,
                phone_number: number,
                ...(!sending && {vercode}),
            }, {signal: controller.signal});
            if (controller.signal.aborted) return;
            // Both existing endpoints acknowledge success with json_success (OK, code 0).
            // 明确核对原接口成功状态，业务失败时保留弹窗和重试机会。
            if (response?.status !== 'OK' || response.code !== 0 ||
                response.success === false || response.data === false) {
                setError(failureMessage(action, response));
                return;
            }
            if (sending) {
                // 只有发送成功后才启动两分钟倒计时，清空上一条验证码以减少误用。
                retryAt.current = Date.now() + 120000;
                setRemaining(120);
                setVercode('');
                setSent(true);
                input.current?.focus();
            } else {
                onSuccess();
            }
        } catch (reason) {
            if (controller.signal.aborted) return;
            setError(failureMessage(action, reason));
            if (!sending) input.current?.select();
        } finally {
            window.clearTimeout(timer);
            // 只允许当前请求清理自己的等待状态，避免旧请求结束时误解锁下一次操作。
            if (active.current === controller) {
                active.current = null;
                if (!controller.signal.aborted) setPending(null);
            }
        }
    }

    return (
        <Dialog open modal onOpenChange={open => {
            if (!open) {
                active.current?.abort();
                onClose();
            }
        }}>
            <DialogContent className="nb-order-dialog nb-order-phone w-125 max-w-[96vw] z-100"
                           onInteractOutside={event => event.preventDefault()}>
                <DialogHeader>
                    <DialogTitle>Verify your phone number</DialogTitle>
                    <DialogDescription>Tap Get code and enter the six digits we text you.</DialogDescription>
                </DialogHeader>
                <div className="text-center font-bold">+{country} {number.replace(/^0/, '')}</div>
                <ButtonGroup className="w-full">
                    <Input ref={input} name="verify-phone-number" id="verify-phone-number"
                           inputMode="numeric" autoComplete="one-time-code" enterKeyHint="done"
                           aria-label="Verification code" aria-describedby="phone-code-feedback"
                           placeholder="6-digit code" value={vercode} readOnly={!!pending}
                           onChange={event => {
                               setVercode(event.target.value.replace(/\D/g, '').slice(0, 6));
                               setError('');
                           }}
                           onKeyDown={event => {
                               if (event.key === 'Enter') {
                                   event.preventDefault();
                                   void request('verify');
                               }
                           }}/>
                    <Button type="button" disabled={!!pending || coolingDown} onClick={() => request('send')}>
                        {pending === 'send' ? 'Sending…' : coolingDown ? 'Resend in ' + remaining + 's'
                            : sent ? 'Resend code' : 'Get code'}
                    </Button>
                </ButtonGroup>
                <div id="phone-code-feedback" className="text-sm font-semibold">
                    {error ? <p role="alert" className="text-red-800">{error}</p> :
                        <p role="status" className="text-teal-900">
                            {sent ? 'Code sent. Use the latest text message.' : 'Wrong number? Close this window to edit it.'}
                        </p>}
                </div>
                <Button type="button" onClick={() => request('verify')}
                        disabled={!!pending || vercode.length !== 6} className="nb-order-cta w-full">
                    {pending === 'verify' ? 'Verifying…' : 'Continue'}
                </Button>
            </DialogContent>
        </Dialog>
    );
}
