// 处理地址搜索、旧地址复核和顾客确认。只有取得明确的地址详情并通过配送区检查后，结账页才允许配送。
'use client';

import {useEffect, useRef, useState} from 'react';
import {apiGet} from '@/lib/frontendApi';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {CheckCircle2, MapPin, Search} from 'lucide-react';
import type {ShippingZone} from '@/types';
import {assessAddress, fromLookup, previousDelivery, savedAddress, reconcileUnit, validCode, needsAddressReview, suggestionMatchesCode, type DeliveryDraft} from './deliveryAddress';

type Suggestion = {address: string; eircode?: string; link?: string; savedRecord?: Record<string, unknown>};
type Props = {
    label: string;
    draft: DeliveryDraft;
    assessment: ReturnType<typeof assessAddress>;
    zones: ShippingZone[];
    onChange: (selection: DeliveryDraft) => void;
};

const bookLimit = 2;

// 常见邮区仅用于排列建议，配送资格和运费以店铺的配送区列表为准。
const preferred = ['A91', 'A92', 'C15', 'A82', 'A83', 'A84', 'A85', 'A86'];
function rank(address: string) {
    const prefix = address.match(/A91|A92|C15|A82|A83|A84|A85|A86/i);
    return prefix ? preferred.indexOf(prefix[0].toUpperCase()) : preferred.length;
}

// 搜索结果还需取回详情，缺少地址或详情链接的候选不能用于核验。
function suggestions(data: any): Suggestion[] {
    if (!Array.isArray(data?.options)) throw new Error('Address search unavailable');
    return data.options
        .filter((entry: any) => typeof entry?.value === 'string' && typeof entry.link?.href === 'string')
        .map((entry: any) => ({address: entry.value, link: entry.link.href}))
        .sort((a: Suggestion, b: Suggestion) => rank(a.address) - rank(b.address));
}

// 限制详情请求的站点和路径并拒绝跳转，避免将地址查询带到意外的网站。
async function lookup(url: string, signal: AbortSignal) {
    const parsed = new URL(url);
    if (parsed.origin !== 'https://api.autoaddress.com' || parsed.username || parsed.password ||
        !/^\/3\.0\/(?:autocomplete|drilldown|lookup)(?:\/|$)/i.test(parsed.pathname)) throw new Error('Invalid address link');
    const response = await fetch(url, {signal, cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer'});
    if (!response.ok) throw new Error('Address lookup unavailable');
    return response.json();
}

export default function AutoAddressInput({label, draft, assessment, zones, onChange}: Props) {
    // 替换地址前暂存建议，顾客取消时保留刚输入的门牌和邮编。
    const [proposal, setProposal] = useState<DeliveryDraft | null>(null);
    const [checking, setChecking] = useState(false);
    const [codeChoices, setCodeChoices] = useState<Suggestion[]>([]);
    const [searchedCode, setSearchedCode] = useState('');
    const {address, code, zone, areas, outsideTown, matches: verified, mismatch, conflict, canCheck, enteredCodes, needsArea} = assessment;
    const [book, setBook] = useState<Suggestion[]>([]);
    const [matches, setMatches] = useState<Suggestion[]>([]);
    const [open, setOpen] = useState(false);
    const [current, setCurrent] = useState(-1);
    const [message, setMessage] = useState('');
    // 输入和选择共用一个可取消任务，旧结果不能覆盖之后填写的地址。
    const task = useRef<AbortController | null>(null);
    const timer = useRef<number | undefined>(undefined);
    const token = useRef<Promise<string> | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const options = [...book, ...matches];
    const expanded = open && options.length > 0;

    // 开始新操作时同时撤销计时器、候选列表和待确认地址，避免旧按钮继续生效。
    function reset() {
        window.clearTimeout(timer.current);
        task.current?.abort();
        setChecking(false);
        setProposal(null);
        setCodeChoices([]);
        setSearchedCode('');
        setBook([]);
        setMatches([]);
        setCurrent(-1);
        setMessage('');
    }

    // 离开配送表单时停止待执行的查询，切回配送后重新使用当前输入。
    useEffect(() => () => {
        window.clearTimeout(timer.current);
        task.current?.abort();
    }, []);

    useEffect(() => {
        if (expanded && current >= 0) document.getElementById('nb-address-' + current)?.scrollIntoView({block: 'nearest'});
    }, [expanded, current]);

    // 手机屏幕较小时对照区可能在视口之外，出现后让键盘和读屏焦点一起跟到确认处。
    useEffect(() => {
        if (!proposal) return;
        const panel = document.getElementById('review-lookup-address');
        if (panel) {
            panel.focus({preventScroll: true});
            panel.scrollIntoView({block: 'center', behavior: 'instant'});
        }
    }, [proposal]);

    // 同一组件复用正在获取的查询凭据，失败后才重新获取，避免每个按键都请求一次。
    function getToken() {
        if (!token.current) {
            token.current = apiGet('/autoaddress/createtoken', undefined, {cache: 'no-store', signal: AbortSignal.timeout(10000)})
                .then(({data}) => {
                    if (!data?.token) throw new Error('Address lookup unavailable');
                    return String(data.token);
                }).catch(reason => { token.current = null; throw reason; });
        }
        return token.current;
    }

    // 只查询爱尔兰地址。搜索失败时允许刷新凭据再试一次，已取消的搜索不再重试。
    async function search(keywords: string, signal: AbortSignal): Promise<Suggestion[]> {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const session = await getToken();
                if (signal.aborted) return [];
                const params = new URLSearchParams({country: 'IE', address: keywords, token: session});
                return suggestions(await lookup('https://api.autoaddress.com/3.0/autocomplete?' + params, signal));
            } catch {
                if (signal.aborted) return [];
                token.current = null;
            }
        }
        throw new Error('Address search unavailable');
    }

    // 哪怕只改门牌或改回原文，也先清掉旧邮编、核验结果和手选配送区。
    function change(next: string) {
        reset();
        setOpen(true);
        // An Eircode selected for the old address must not follow a new address.
        onChange({address: next, eircode: '', clearedCode: !!(draft.clearedCode || code || draft.verified)});
        const keywords = next.trim();
        if (keywords.length < 3) return;
        const {signal} = task.current = new AbortController();
        // 先给店内联想一个短暂的响应窗口。无匹配或接口出错时马上补查 Autoaddress，
        // 慢请求也只多等 180ms。继续打字或选中候选会由 reset 取消尚未发出的查询。
        timer.current = window.setTimeout(() => {
            let started = false;
            const suggestExternal = () => {
                if (started || signal.aborted) return;
                started = true;
                void search(keywords, signal).then(rows => {
                    if (signal.aborted) return;
                    setMatches(rows);
                    if (!rows.length) setMessage('No Autoaddress match. Check the spelling or enter the Eircode below.');
                }).catch(() => {
                    if (!signal.aborted) setMessage('Address search is unavailable. Retry with your Eircode or choose Collection.');
                });
            };
            timer.current = window.setTimeout(suggestExternal, 180);
            // 只限制店内候选，给外部地址留位置。旧接口若忽略 limit，前端仍最多显示两条。
            apiGet('/addressbooks', {keywords, limit: bookLimit}, {signal, cache: 'no-store'}).then(({data}) => {
                if (signal.aborted) return;
                const items: unknown[] = Array.isArray(data?.items) ? data.items : [];
                const rows: Suggestion[] = [];
                for (const raw of items) {
                    if (!raw || typeof raw !== 'object') continue;
                    const savedRecord = raw as Record<string, unknown>;
                    const {address, eircode} = previousDelivery(savedRecord);
                    if (!address || rows.some(row => row.address === address && row.eircode === eircode)) continue;
                    rows.push({address, eircode, savedRecord});
                    if (rows.length === bookLimit) break;
                }
                if (!rows.length) return suggestExternal();
                setCurrent(-1);
                setBook(rows);
            }).catch(suggestExternal);
        }, 170);
    }

    // A previous order or a local address-book item is a hint, not proof.
    // Follow the provider's signed link and compare the actual lookup result.
    async function resolve(item?: Suggestion, expectedCode = '') {
        reset();
        setOpen(false);
        // 地址簿记录仅用于回填，保留原字段以识别旧邮编冲突，之后仍需顾客核验。
        if (item && !item.link) {
            onChange(savedAddress(item.address, item.eircode, item.savedRecord));
            return;
        }
        // 开始核验新目的地时立即撤销上次成功状态，防止等待或失败期间继续付款。
        if (draft.verified) onChange({...draft, verified: undefined, addedUnit: undefined});
        setSearchedCode(expectedCode);
        const {signal} = task.current = new AbortController();
        // 详情查询超时后允许顾客自己重试或改自取，不能默认放行配送。
        const timeout = window.setTimeout(() => {
            if (signal.aborted) return;
            task.current?.abort();
            setChecking(false);
            setMessage('Address search timed out. Please retry or choose Collection.');
        }, 15000);
        setChecking(true);
        try {
            if (!item) {
                const rows = await search(expectedCode, signal);
                if (signal.aborted) return;
                if (!rows.length) throw new Error('No matches');
                // 一个邮编返回多个选项时让顾客选择，不能默认把第一条当作收货门牌。
                if (rows.length > 1) {
                    setCodeChoices(rows);
                    return;
                }
                item = rows[0];
            }
            if (!item.link) throw new Error('Missing link');
            const result = await lookup(item.link, signal);
            if (signal.aborted) return;
            // 部分建议会先细分到楼栋或单元。遇到下一级选项时继续选择，直到返回完整详情。
            if (result.type !== 'lookup') {
                const rows = suggestions(result);
                if (!rows.length) throw new Error('Empty address');
                if (expectedCode) setCodeChoices(rows);
                else {
                    setMatches(rows);
                    input.current?.focus();
                    setOpen(true);
                }
                return;
            }
            const found = fromLookup(result.address);
            // 服务商只给地址、未给邮编时继续拦截，避免司机根据不完整信息导航。
            if (!found.eircode) {
                throw new Error('Missing Eircode');
            }
            // 建议标题、详情和手填邮编分开核对，防止模糊查询返回其他住户的地址。
            if (!suggestionMatchesCode(item.address, found.eircode)) throw new Error('Different Eircode');
            const next = reconcileUnit(address, found);
            if (expectedCode) {
                if (next.eircode !== expectedCode) throw new Error('Different Eircode');
                // A code can point to an entirely different house. Ask before
                // replacing even a single differing street or apartment number.
                // 即使邮编相同，门牌或公寓号有变化也要先展示对照，等待顾客接受。
                if (conflict || !address || address.toLowerCase() !== next.address.toLowerCase()) {
                    setProposal(next);
                    return;
                }
            } else if (conflict || needsAddressReview(address, code, next)) {
                setProposal(next);
                return;
            }
            // Verifying the same home must not silently undo an allowed
            // manual area choice. A changed address gets a fresh selection.
            // 核验同一住址时保留原有效选区，换地址后重新匹配。按地址查出新住址时不继承旧选择。
            onChange(expectedCode ? {...next, zoneChoice: draft.zoneChoice} : next);
        } catch (reason) {
            if (signal.aborted) return;
            const kind = reason instanceof Error ? reason.message : '';
            const lead = 'We couldn’t verify this Eircode. ';
            if (kind === 'Outside Ireland') setMessage('Select an address in Ireland within our delivery area.');
            else if (kind === 'No matches' || kind === 'Empty address') setMessage(lead + 'No matching address found. Check the spelling or search by street.');
            else if (kind === 'Missing Eircode') setMessage(lead + 'This result has no Eircode. Choose a full address or enter the code below.');
            else if (kind === 'Different Eircode' || kind === 'Inconsistent address result') setMessage(lead + 'The returned code differs. Select your address again.');
            else setMessage(lead + 'Address search is unavailable. Retry or choose Collection.');
        } finally {
            window.clearTimeout(timeout);
            if (!signal.aborted) setChecking(false);
        }
    }

    return (
        <div className="nb-delivery-fields">
            <Label htmlFor="address">{label}</Label>
            {draft.saved && !proposal && !checking && !conflict && (
                <p className="nb-saved-check">{code
                    ? 'Saved address · Check your Eircode to confirm this delivery.'
                    : 'Saved address · Find or enter the Eircode for this delivery.'}</p>
            )}
            <div className="relative">
                <Input id="address" ref={input} className="h-11" role="combobox" autoComplete="off"
                       placeholder="Street address or Eircode" value={draft.address}
                       aria-describedby="address-guidance"
                       aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? 'nb-address-list' : undefined}
                       aria-activedescendant={expanded && current >= 0 ? 'nb-address-' + current : undefined}
                       onChange={event => change(event.target.value)}
                       onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
                       onBlur={() => {setOpen(false); setCurrent(-1);}}
                       onKeyDown={event => {
                           if (event.key === 'Escape') { setOpen(false); setCurrent(-1); return; }
                           if (!options.length || event.nativeEvent.isComposing) return;
                           if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                               event.preventDefault();
                               setOpen(true);
                               setCurrent(event.key === 'ArrowDown' ? (current + 1) % options.length :
                                   current <= 0 ? options.length - 1 : current - 1);
                           } else if (event.key === 'Enter' && expanded && options[current]) {
                               event.preventDefault();
                               void resolve(options[current]);
                           }
                       }}/>
                {expanded && <div role="listbox" id="nb-address-list" aria-label="Address suggestions"
                    className="absolute top-full bg-white mt-1 shadow-sm rounded-sm left-0 w-full z-10 overflow-hidden">
                    {options.map((item, index) => (
                        <div key={index + ':' + item.address} role="option" aria-selected={index === current}
                             id={'nb-address-' + index} className="cursor-pointer aria-selected:bg-amber-100"
                             onMouseDown={event => event.preventDefault()}
                             onClick={() => void resolve(item)}>
                            <span className={item.savedRecord ? 'nb-source-book' : 'nb-source-auto'}>
                                {item.savedRecord ? 'Address book' : 'Autoaddress'}
                            </span>
                            <span>{item.address}</span>
                        </div>
                    ))}
                </div>}
            </div>

            <div id="address-guidance" role="status" aria-live="polite">
                {!checking && !proposal && !verified && !conflict && !message && (
                    <p className={draft.clearedCode && !code ? 'nb-code-cleared' : 'nb-code-help'}>
                        {draft.clearedCode && !code ? 'Address changed. The previous Eircode was cleared. ' : ''}
                        {code ? (canCheck ? 'Check the Eircode below to confirm your delivery address.' : 'Enter the full seven-character Eircode.')
                            : 'Choose a full address from the list or enter its Eircode below.'}
                    </p>
                )}
                {conflict && !proposal && !checking && (
                    <div className="nb-code-cleared" id="postcode-warning">
                        <strong>These Eircodes don’t match.</strong> Check the correct one below or search for your address again.
                        <div className="nb-code-actions">
                            {enteredCodes.filter(validCode).map(value => (
                                <button key={value} type="button" className="nb-check-action" onClick={() => void resolve(undefined, value)}>
                                    Check {value}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                {!verified && !conflict && !code && address.length >= 3 && !checking && !expanded && !proposal && (
                    <button id="find-eircode" className="nb-search-again" type="button" onClick={() => {
                        input.current?.focus();
                        change(draft.address);
                    }}><Search size={16} aria-hidden/>Find my Eircode</button>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                <div className="space-y-2">
                    <Label htmlFor="city">Delivery Area</Label>
                    <select id="city" className="w-full h-11 px-2" value={needsArea ? '' : zone?.id ?? ''}
                            onChange={event => {
                                reset();
                                onChange({...draft, zoneChoice: event.target.value});
                            }}>
                        <option value="" disabled>{needsArea ? 'Choose your delivery area' : 'Enter an address'}</option>
                        {zones.map(item => (
                            <option key={item.id} value={item.id} disabled={!areas.includes(item)}>
                                {item.title} (€{Number(item.fee).toFixed(2)})
                            </option>
                        ))}
                    </select>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="eircode">Eircode</Label>
                    <Input id="eircode" autoComplete="postal-code" autoCapitalize="characters" spellCheck={false}
                        className="h-11" placeholder="Your Eircode" aria-invalid={mismatch}
                        aria-describedby={mismatch ? 'postcode-warning' : undefined}
                        value={draft.eircode}
                        onChange={event => {
                            reset();
                            setOpen(false);
                            onChange({...draft, eircode: event.target.value, savedCodes: undefined, saved: false});
                        }}/>
                </div>
            </div>
            {needsArea && !expanded && (
                <p className="nb-check-note">More than one area matches. Select your delivery area to confirm the fee.</p>
            )}
            {mismatch && !conflict && <p id="postcode-warning" role="alert" className="nb-check-note">
                This address has Eircode {draft.verified?.eircode}. Restore it or check the new code.
            </p>}
            {checking && <p className="nb-check-note" role="status">Looking up your address…</p>}
            {message && !expanded && <p className="nb-check-note" role="status">{message}</p>}
            {assessment.ready && zone && <div className="nb-check-result" role="status">
                <CheckCircle2 size={18} aria-hidden/><span>Address matches {code}{draft.addedUnit && <small className="block">Your added detail, {draft.addedUnit}, will be sent to the driver.</small>}</span>
            </div>}
            {canCheck && !proposal && !checking && !codeChoices.length && (
                <button id="check-eircode" type="button" className="nb-check-action" onClick={() => void resolve(undefined, code)}>
                    <Search size={16}/>Check Eircode · {code}
                </button>
            )}
            {codeChoices.length > 0 && <div className="nb-address-review">
                <strong>Choose your address for {searchedCode}</strong>
                {codeChoices.map((choice, i) => <button key={i} type="button" className="nb-check-action"
                    onClick={() => void resolve(choice, searchedCode)}>{choice.address}</button>)}
            </div>}
            {proposal && <div className="nb-address-review" id="review-lookup-address" tabIndex={-1} aria-labelledby="check-destination-title" role="group">
                <h4 id="check-destination-title">Check the delivery address</h4>
                {(address || enteredCodes.length > 0) && <><strong>{draft.saved ? 'Saved address' : 'Address entered'}</strong>
                    <p className="nb-previous-line">{address}</p>
                    {enteredCodes.length > 0 && <p>{enteredCodes.join(' / ')}</p>}</>}
                <strong><MapPin size={17} aria-hidden/>{proposal.eircode} matches this address</strong>
                <p>{proposal.address}</p>
                <p className="nb-route-hint">Your driver follows the Eircode. Check the house or flat number.</p>
                <button id="use-checked-address" type="button" className="nb-check-action"
                    onClick={() => {reset(); onChange(proposal);}}>Use this address</button>
                <button type="button" className="nb-check-edit" onClick={() => {reset(); input.current?.focus();}}>Edit instead</button>
            </div>}
            {address && !zone && !expanded && !checking && !proposal && (
                <p className="nb-check-note">{outsideTown ? 'We couldn’t match this town to a delivery area.'
                        : 'Enter the town separately from the street name.'}
                    {' '}<a href="/delivery-areas" target="_blank" rel="noopener noreferrer">Check delivery areas</a></p>
            )}
            {zone && !assessment.hasStreet && !expanded && !checking && (
                <p className="nb-check-note">Add your house name or number and street.</p>
            )}
        </div>
    );
}
