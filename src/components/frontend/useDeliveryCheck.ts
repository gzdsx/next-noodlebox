// 初次回填只取会员自己的收货信息。核验凭据由本站签发，只保留在本次结账页面中。
import {useCallback, useState} from 'react';
import type {ShippingZone} from '@/types';
import {assessAddress, previousDelivery, savedAddress, type DeliveryDraft} from './deliveryAddress';

type Check = {draft: DeliveryDraft; owner: string};

export function useDeliveryCheck(saved: Record<string, unknown>, zones: ShippingZone[], member: unknown, previousZone?: unknown) {
    const owner = String(member ?? '').trim();
    const [entry, setEntry] = useState<Check>(() => {
        const previous = previousDelivery(saved);
        const draft = savedAddress(previous.address, previous.eircode, saved);
        // Only a matching highest-price area may inherit an existing choice.
        if (draft.address && (typeof previousZone === 'number' || typeof previousZone === 'string')) {
            draft.zoneChoice = String(previousZone);
        }
        return {owner, draft};
    });

    // 同页切换会员时，旧顾客的输入、凭据和迟到的请求都不能进入新订单。
    const changedOwner = entry.owner !== owner;
    const delivery: DeliveryDraft = changedOwner ? {address: '', eircode: ''} : entry.draft;
    if (changedOwner) setEntry({owner, draft: delivery});

    const setDelivery = useCallback((draft: DeliveryDraft) => {
        setEntry(current => current.owner === owner ? {owner, draft} : current);
    }, [owner]);

    // 下单前仍须核对完整地址、附加单元号、邮编和当前配送区，服务端再核对凭据。
    const validNow = useCallback(() => !!owner && !!delivery.proof?.trim() && assessAddress(delivery, zones).ready,
        [owner, delivery, zones]);
    return {delivery, setDelivery, validNow, restoring: false};
}
