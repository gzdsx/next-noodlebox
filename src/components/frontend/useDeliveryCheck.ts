// 只在本浏览器复用一次已通过的地址核验。这里的摘要用于避免误用旧地址，不能代替服务端鉴权。
import {useCallback, useEffect, useRef, useState} from 'react';
import type {ShippingZone} from '@/types';
import {assessAddress, previousDelivery, savedAddress, type DeliveryDraft} from './deliveryAddress';

const key = 'nb.deliveryCheck.v1';
const lifetime = 30 * 24 * 60 * 60 * 1000;
type Check = {draft: DeliveryDraft; at: number; owner: string; reused?: boolean};
type Memo = {at: number; area: number | null; unit: boolean; hash: string};

function current(at: number) {
    const age = Date.now() - at;
    return Number.isSafeInteger(at) && at > 0 && age >= 0 && age < lifetime;
}

function forget() {
    try { localStorage.removeItem(key); } catch { /* 隐私模式仍可当次核验。 */ }
}

// 不保存姓名、电话、账号、街道、邮编或查询令牌。配送区编号只用来还原服务商返回的镇名，
// 不决定配送资格或运费。房间号若是顾客补填，下次仍要单独提示给司机。
async function fingerprint(owner: string, address: string, code: string, town: string, memo: Omit<Memo,'hash'>) {
    const input = JSON.stringify([key, owner, address, code, town, memo.area, memo.unit, memo.at]);
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function restore(draft: DeliveryDraft, owner: string, zones: ShippingZone[]) {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const memo: Memo = JSON.parse(raw);
    if (!memo || !current(memo.at)) { forget(); return; }
    if (typeof memo.unit !== 'boolean' || typeof memo.hash !== 'string') return;
    const {address, code, canCheck} = assessAddress(draft, zones);
    // 仅允许初始回填的完整地址，冲突邮编、只填邮编、地址簿中随意选的记录都不能直接放行。
    if (!draft.saved || !canCheck || !address || !draft.eircode || address !== draft.address) return;
    const town = memo.area === null ? '' : zones.find(z => z.id === memo.area)?.title;
    if (town == null || memo.hash !== await fingerprint(owner, address, code, town, memo)) return;
    if (!current(memo.at) || localStorage.getItem(key) !== raw) return;
    const unit = memo.unit ? address.split(', ')[0] : undefined;
    const street = unit ? address.slice(unit.length + 2) : address;
    const result = {address, eircode: code, town, addedUnit: unit, verified: {address: street, eircode: code}};
    const check = assessAddress(result, zones);
    // 仍使用本次店铺配置校验地址。多区匹配时只复用门牌核验，运费区仍需顾客重新选。
    if (!check.matches || !check.hasStreet || !check.zone) return;
    return {draft: result, owner, at: memo.at, reused: true};
}

export function useDeliveryCheck(saved: Record<string, unknown>, zones: ShippingZone[], member: unknown) {
    const owner = String(member ?? '').trim();
    const [entry, setEntry] = useState<Check>(() => {
        const previous = previousDelivery(saved);
        return {draft: savedAddress(previous.address, previous.eircode, saved), at: 0, owner: ''};
    });
    const initial = useRef(entry);
    const [checkedOwner, setCheckedOwner] = useState('');
    const {draft, at} = entry;
    const active = !!draft.verified && entry.owner === owner;
    const delivery = active || !draft.verified ? draft : {...draft, verified: undefined};

    // 先读 30 天核验记录。比对完成前不发外部查询，避免老顾客刷新时重复计费。
    const restoring = !!(owner && entry === initial.current && draft.saved && checkedOwner !== owner);
    // 只在首次回填尝试恢复。读取摘要期间若顾客已改地址，不能覆盖新输入或进行中的查询。
    useEffect(() => {
        if (!restoring) return;
        let cancelled = false;
        void restore(draft, owner, zones).then(found => {
            if (found && !cancelled) setEntry(prev => prev === entry ? found : prev);
        }).catch(() => { /* 浏览器禁用存储时仍可在线核验。 */ })
          .finally(() => { if (!cancelled) setCheckedOwner(owner); });
        return () => { cancelled = true; };
    }, [entry, draft, owner, zones, restoring]);

    function setDelivery(next: DeliveryDraft) {
        const same = active && next.verified === draft.verified;
        if (!same && (draft.verified || entry === initial.current)) forget();
        if (same) setEntry({...entry, draft: next});
        else setEntry({draft: next, at: next.verified ? Date.now() : 0, owner});
    }

    // 只有本次取得完整详情、顾客接受且区域可用时才写入。刷新、切换付款方式、命中记录都不续期。
    useEffect(() => {
        if (!owner || !active || entry.reused || !current(at)) return;
        const {ready, zone, address, code} = assessAddress(draft, zones);
        if (!ready || !zone) return;
        const town = draft.town ? zone.title : '';
        const memo = {at, area: town ? zone.id : null, unit: !!draft.addedUnit};
        let cancelled = false;
        void fingerprint(owner, address, code, town, memo).then(hash => {
            if (!cancelled) localStorage.setItem(key, JSON.stringify({...memo, hash}));
        }).catch(() => { /* 存储受限不影响本次正常结账。 */ });
        return () => { cancelled = true; };
    }, [entry, active, owner, at, draft, zones]);

    // 长时间挂起的手机页面可能错过计时器。回到前台、开始付款和真正建单前分别检查。
    const validNow = useCallback(() => {
        if (active && current(at)) return true;
        if (draft.verified) setEntry(prev => prev !== entry ? prev : {
            draft: {address: draft.address, eircode: draft.eircode}, at: 0, owner
        });
        return false;
    }, [active, at, draft, entry, owner]);
    useEffect(() => {
        if (!draft.verified) return;
        let timer: number;
        const check = () => {
            window.clearTimeout(timer);
            if (validNow()) timer = window.setTimeout(check, Math.min(2_000_000_000, at + lifetime - Date.now()));
        };
        check();
        window.addEventListener('pageshow', check);
        document.addEventListener('visibilitychange', check);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('pageshow', check);
            document.removeEventListener('visibilitychange', check);
        };
    }, [at, draft, validNow]);
    return {delivery, setDelivery, validNow, restoring};
}
