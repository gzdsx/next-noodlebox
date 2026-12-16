// 管理当前浏览会话中的订单备注草稿和本地测试标记。
'use client';

import React, {useCallback, useEffect, useState} from 'react';
import {PencilLine} from 'lucide-react';

const key = 'nb.orderNote';
const marker = 'TEST ORDER - DO NOT COOK OR DELIVER. 测试单，不要做！不要送！';

// 本地预览给厨房加上测试提醒，标记本身不会阻止下单或付款。
function localOrder() {
    return process.env.NEXT_PUBLIC_NB_LOCAL === '1' ||
        (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname));
}

// 使用当前标签页的会话存储保留未提交的备注。
function draft() {
    try { return window.sessionStorage.getItem(key) || ''; } catch { return ''; }
}

// 购物车清空或订单成功后移除旧草稿。
export function forgetOrderNote() {
    try { window.sessionStorage.removeItem(key); } catch { /* Storage may be disabled. */ }
}

export function useOrderNote() {
    const [value, setValue] = useState<string | null>(null);
    const [test, setTest] = useState(false);
    useEffect(() => {
        setValue(draft());
        setTest(localOrder());
    }, []);

    // 顾客编辑备注时同步保存草稿。
    const edit = useCallback((next: string) => {
        setValue(next);
        if (!next) return forgetOrderNote();
        try { window.sessionStorage.setItem(key, next); } catch { /* Keep this edit in memory. */ }
    }, []);

    // Read the draft on demand if the initial calculation runs before the first effect.
    // 生成最终备注时只保留一份测试提醒。
    const forOrder = () => {
        const text = value ?? draft();
        if (!localOrder() || text.startsWith(marker)) return text;
        return text ? marker + '\n' + text : marker;
    };

    return {value: value ?? '', edit, test, forOrder};
}

export function OrderNote({note}: {note: ReturnType<typeof useOrderNote>}) {
    return (
        <div className="nb-order-note">
            <label htmlFor="nb-order-note"><PencilLine size={17} aria-hidden/>Order note <small>Optional</small></label>
            <textarea id="nb-order-note" rows={2} placeholder="Anything we should know?"
                      value={note.value} onChange={event => note.edit(event.target.value)} />
            {note.test && <p className="nb-order-marker" role="note">{marker}</p>}
        </div>
    );
}

