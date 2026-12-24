// 商品备注只在当前标签页按会员和购物车行保存。结账仍只提交原接口的 buyer_note。
import type {CartItem} from '@/types';

type Portion = {qty: number; text: string};
export type ItemNotes = Record<string, Portion[]>;
type Draft = {general:string; notes:ItemNotes; products:Record<string,number>};
const empty: Draft = {general:'', notes:{}, products:{}};
const total = (a: Portion[]) => a.reduce((n, group) => n + group.qty, 0);

// 若顾客用购物车的加减按钮改量，单一要求适用于整行。合并行按后加先减，增加的部分保持空白待核对。
function resize(groups:Portion[], qty:number):Portion[] {
    if (qty <= 0) return [];
    if (!groups.length) return [{qty, text:''}];
    if (groups.length === 1) return [{qty, text:groups[0].text}];
    const next: Portion[] = [];
    let left = qty;
    for (const group of groups) {
        if (left <= 0) break;
        const count = Math.min(group.qty, left);
        next.push({qty:count, text:group.text});
        left -= count;
    }
    if (left > 0) next.push({qty:left, text:''});
    return next;
}

export function adjustItemNote(notes:ItemNotes, id:number, qty:number):ItemNotes {
    if (!notes[id]) return notes;
    const updated = {...notes};
    const groups = resize(notes[id],qty);
    if (groups.some(group => group.text.trim())) updated[id] = groups;
    else delete updated[id];
    return updated;
}

// 服务端可能把相同规格合并到同一行。保留之前的份数，即使某一批没有特殊要求也不继承别人的备注。
export function appendItemNote(notes:ItemNotes, id:number, beforeQty:number, qty:number, text:string):ItemNotes {
    const cleaned = text.trim();
    if (!cleaned && !notes[id]) return notes;
    const groups = resize(notes[id] || [], beforeQty);
    const last = groups[groups.length - 1];
    if (last && last.text === cleaned) last.qty += qty;
    else groups.push({qty,text:cleaned});
    return {...notes,[id]:groups};
}

function dishLabel(item:CartItem, rows:CartItem[]) {
    const title = item.title?.trim() || 'Item #' + item.product_id;
    if (!rows.some(row => row.id !== item.id && row.title?.trim() === item.title?.trim())) return title;
    const choices = [
        item.sku_name,
        ...(Array.isArray(item.options) ? item.options.map(o => o.value) : []),
        ...(Array.isArray(item.additional_options) ? item.additional_options.map(o => o.name) : []),
    ].filter(x => x && !/^none$/i.test(x));
    return choices.length ? title + ' (' + choices.join(', ') + ')' : title;
}

// 购物车、结账预览和厨房文本共用相同的名称和份数；只取当前购物车的行，不按菜名找记录。
export function itemNoteGroups(rows:CartItem[], notes:ItemNotes) {
    return rows.flatMap(row => {
        const id = Number(row.id), count = Number(row.quantity);
        if (!notes[id] || !Number.isSafeInteger(count) || count < 1) return [];
        const groups = resize(notes[id],count);
        const title = dishLabel(row, rows);
        const changed = total(notes[id]) !== count;
        return groups.map(({qty,text},index) => ({
            id, index, text, qty, changed, label: title + (count > 1 ? ' × ' + qty : ''),
        }));
    });
}

export function formatItemNotes(rows:CartItem[], notes:ItemNotes, general=''):string {
    const lines = itemNoteGroups(rows,notes)
        .filter(group => group.text.trim())
        .map(group => group.label + ' — ' + group.text.trim().replace(/[\r\n]+/g,' '));
    if (!lines.length) return general;
    if (general.trim()) lines.push('Order note — ' + general.trim());
    return lines.join('\n');
}

// 同一页内存用于 Safari 隐私模式；持久化仅用 sessionStorage，不写会员档案或顾客的长期地址。
const memory = new Map<string,Draft>();
const listeners = new Set<() => void>();
const storageKey = (owner:string) => 'nb.notes.v2.' + owner;
const validId = (id:number) => Number.isSafeInteger(id) && id > 0;
export function subscribeNotes(listener:()=>void) {
    listeners.add(listener);
    return () => {listeners.delete(listener);};
}
export function readNotes(owner:string):Draft {
    if (!owner || typeof window === 'undefined') return empty;
    const known = memory.get(owner);
    if (known) return known;
    let draft = empty;
    try {
        const raw = window.sessionStorage.getItem(storageKey(owner));
        if (raw) {
            const saved = JSON.parse(raw);
            const notes:ItemNotes = {}, products:Record<string,number> = {};
            for (const [id,rows] of Object.entries(saved.notes || {})) {
                if (validId(Number(id)) && validId(saved.products?.[id]) && Array.isArray(rows) &&
                    rows.length && rows.every(g => g && validId(g.qty) && typeof g.text === 'string')) {
                    notes[id] = rows;
                    products[id] = saved.products[id];
                }
            }
            draft = {general:typeof saved.general === 'string' ? saved.general : '',notes,products};
        }
    } catch { /* 关闭存储时仍能在本页点餐。 */ }
    memory.set(owner,draft);
    return draft;
}

export function writeNotes(owner:string, next:Draft) {
    if (!owner || typeof window === 'undefined') return;
    memory.set(owner,next);
    try {
        if (!next.general && !Object.keys(next.notes).length) window.sessionStorage.removeItem(storageKey(owner));
        else window.sessionStorage.setItem(storageKey(owner), JSON.stringify(next));
    } catch { /* 内存草稿仍可在当前页面使用。 */ }
    listeners.forEach(fn => fn());
}
export function clearNotes(owner:string) {
    writeNotes(owner,empty);
}

// 升级前的 nb.orderNote 是整单文字。仅首次在已登录的非空购物车迁移，不拆解或覆盖新备注。
export function migrateOrderNote(owner:string) {
    if (!owner) return;
    try {
        const legacy = window.sessionStorage.getItem('nb.orderNote');
        if (!legacy) return;
        const old = readNotes(owner);
        window.sessionStorage.removeItem('nb.orderNote');
        if (!old.general) writeNotes(owner,{...old,general:legacy});
    } catch { /* 浏览器禁止存储。 */ }
}

export function currentNotes(rows:CartItem[], draft:Draft):ItemNotes {
    const notes:ItemNotes = {};
    for (const row of rows) {
        const id = Number(row.id);
        if (draft.products[id] === Number(row.product_id) && draft.notes[id]) notes[id] = draft.notes[id];
    }
    return notes;
}

// 只在 /carts 确认行号后写入。取购物车已有数量，避免把新备注分给此前无备注的份数。
export function addedNote(owner:string,id:number,previous:CartItem|undefined,item:CartItem,text:string) {
    if (!owner || !validId(id)) return;
    const old = readNotes(owner);
    const same = old.products[id] === Number(item.product_id);
    const prior = previous && Number(previous.product_id) === Number(item.product_id)
        ? Number(previous.quantity) : same && old.notes[id] ? total(old.notes[id]) : 0;
    const base = same ? old.notes : adjustItemNote(old.notes,id,0);
    const notes = appendItemNote(base,id,prior,Number(item.quantity),text);
    if (notes === old.notes) return;
    const products = {...old.products,[id]:Number(item.product_id)};
    writeNotes(owner,{...old,notes,products});
}

export function changedNote(owner:string,id:number,qty:number) {
    const old = readNotes(owner);
    if (!old.notes[id]) return false;
    const notes = adjustItemNote(old.notes,id,qty);
    const products = {...old.products};
    if (!notes[id]) delete products[id];
    writeNotes(owner,{...old,notes,products});
    return old.notes[id].length > 1;
}

// 在购物车内编辑某一批的要求，清空某格不清空整单和其他菜品。
export function editItemNote(owner:string,row:CartItem,index:number,text:string) {
    const id = Number(row.id), old = readNotes(owner);
    if (!old.notes[id] || old.products[id] !== Number(row.product_id)) return;
    const groups = resize(old.notes[id],Number(row.quantity));
    if (!groups[index]) return;
    groups[index].text = text;
    writeNotes(owner,{...old,notes:{...old.notes,[id]:groups}});
}
