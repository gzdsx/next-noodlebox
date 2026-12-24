// 商品备注和整单说明在购物车、结账页保持可编辑，厨房只收到一份合并后的文字。
'use client';

import React, {useCallback, useEffect, useState, useSyncExternalStore} from 'react';
import {PencilLine} from 'lucide-react';
import {useSession} from 'next-auth/react';
import {useCart} from '@/contexts/CartContext';
import {
    clearNotes, currentNotes, editItemNote, formatItemNotes, itemNoteGroups, migrateOrderNote,
    readNotes, subscribeNotes, writeNotes
} from './itemNotes';

const marker = 'TEST ORDER - DO NOT COOK OR DELIVER. 测试单，不要做！不要送！';

// 本地预览给厨房加上测试提醒，标记本身不会阻止下单或付款。
function localOrder() {
    return process.env.NEXT_PUBLIC_NB_LOCAL === '1' ||
        (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname));
}

export function useOrderNote() {
    const {items,cartReady} = useCart();
    const session = useSession();
    const owner = String(session.data?.user?.id ?? '');
    const draft = useSyncExternalStore(subscribeNotes, () => readNotes(owner), () => readNotes(''));
    const [test, setTest] = useState(false);
    useEffect(() => {
        setTest(localOrder());
        if (cartReady && items.length) migrateOrderNote(owner);
    }, [owner,cartReady,items.length]);

    // 清空整单输入框不动各菜要求。服务端读取失败也可能返回空数组，只有确认删除或建单才真正清空。
    const edit = useCallback((general: string) => {
        if (!items.length && !general) return;
        writeNotes(owner,{...readNotes(owner),general});
    }, [owner,items.length]);
    const editLine = (id:number,index:number,text:string) => {
        const row = items.find(item => Number(item.id) === id);
        if (row) editItemNote(owner,row,index,text);
    };

    // 下单前取最新值，避免弹层或首次报价的异步回调捕获旧备注。
    const forOrder = () => {
        const now = readNotes(owner);
        const general = localOrder() && now.general.startsWith(marker)
            ? now.general.slice(marker.length).trimStart() : now.general;
        const text = formatItemNotes(items,currentNotes(items,now),general);
        return localOrder() ? (text ? marker + '\n' + text : marker) : text;
    };
    return {
        value:draft.general, edit, editLine, test, forOrder,
        groups:itemNoteGroups(items,currentNotes(items,draft)),
        clear:() => clearNotes(owner),
    };
}

export function OrderNote({note}: {note: ReturnType<typeof useOrderNote>}) {
    return (
        <div className="nb-order-note">
            {note.groups.length > 0 && (
                <fieldset className="mb-5 min-w-0 space-y-3">
                    <legend className="mb-2 font-bold">Item notes</legend>
                    {note.groups.some(g => g.changed) && (
                        <p className="nb-order-marker" role="status">Quantities changed. Check the notes for each portion.</p>
                    )}
                    {note.groups.map(group => {
                        const id = 'nb-item-note-' + group.id + '-' + group.index;
                        return <div key={id}>
                            <label htmlFor={id} className="block break-words">{group.label}</label>
                            <textarea id={id} rows={2} maxLength={300} placeholder="Note for this item"
                                      value={group.text} onChange={event => note.editLine(group.id,group.index,event.target.value)}/>
                        </div>;
                    })}
                </fieldset>
            )}
            <label htmlFor="nb-order-note"><PencilLine size={17} aria-hidden/>Order note <small>Optional</small></label>
            <textarea id="nb-order-note" rows={2} placeholder="Anything for the whole order?"
                      value={note.value} onChange={event => note.edit(event.target.value)} />
            {note.test && <p className="nb-order-marker" role="note">{marker}</p>}
        </div>
    );
}
