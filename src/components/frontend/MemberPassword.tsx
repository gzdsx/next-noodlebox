// 密码输入控件共用显示和隐藏操作，自动填充类型与长度限制由调用方传入。
'use client';

import {useState} from 'react';
import {Eye, EyeOff} from 'lucide-react';
import styles from './MemberAccess.module.css';

type Props = {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    newPassword?: boolean;
    minLength?: number;
    describedBy?: string;
};

// 切换密码可见性时不触发表单提交。
export default function MemberPassword({id, label, value, onChange, newPassword = false, minLength, describedBy}: Props) {
    const [shown, setShown] = useState(false);

    return (
        <div>
            <label htmlFor={id}>{label}</label>
            <div className={styles.secret}>
                <input id={id} type={shown ? 'text' : 'password'} required minLength={minLength}
                       aria-describedby={describedBy}
                       autoComplete={newPassword ? 'new-password' : 'current-password'}
                       value={value} onChange={(event) => onChange(event.target.value)} />
                <button type="button" aria-label={(shown ? 'Hide ' : 'Show ') + label.toLowerCase()}
                        aria-controls={id} onClick={() => setShown(!shown)}>
                    {shown ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
                </button>
            </div>
        </div>
    );
}
