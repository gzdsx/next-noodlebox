// 处理地址搜索、旧地址复核和顾客确认。只有取得明确的地址详情并通过配送区检查后，结账页才允许配送。
'use client';

import {useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState} from 'react';
import {apiGet} from '@/lib/frontendApi';
import {deliveryRequest} from './deliveryRequest';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {CheckCircle2, MapPin, Search} from 'lucide-react';
import type {ShippingZone} from '@/types';
import {assessAddress, clearlyOutside, fromLookup, previousDelivery, savedAddress, reconcileUnit, validCode, needsAddressReview, suggestionMatchesCode, formatCode, type DeliveryDraft} from './deliveryAddress';

type Suggestion = {address: string; eircode?: string; link?: string; savedRecord?: Record<string, unknown>; more?: () => void};
export type AddressStep = 'idle' | 'checking' | 'review' | 'choose' | 'retry';
// 仅在本次结账的草稿中标记已启动的自动核验。切换配送区、自取再切回都不重复付费。
type InputDraft = DeliveryDraft & {autoChecked?: true};
type Props = {
    restoring: boolean;
    onStep: (step: AddressStep) => void;
    label: string;
    draft: InputDraft;
    assessment: ReturnType<typeof assessAddress>;
    zones: ShippingZone[];
    onChange: (selection: InputDraft) => void;
};

const bookLimit = 3;
const externalLimit = 8;

type CheckedChoice = {found: DeliveryDraft; destination: string; proof: string};

// A refreshed signature or token may point at the same provider record. Never group
// by postcode, approximate spelling or house number. Keep unit choices separate.
function choiceKey(item: Suggestion) {
    if (!item.link) return;
    try {
        const url = new URL(item.link);
        if (url.origin !== 'https://api.autoaddress.com' || !/^\/3\.0\/lookup\/?$/i.test(url.pathname) ||
            url.username || url.password || url.hash) return;
        const id = url.searchParams.get('aa3id') || url.searchParams.get('aa3Id');
        return JSON.stringify([id ? 'id' : 'link', id || item.link, item.address]);
    } catch { return; }
}

function standaloneCode(value: string) {
    return validCode(value) && savedAddress(value, '').eircode === formatCode(value);
}

// Split the display only. Selection still receives the original suggestion.
function OptionText({item}: {item: Suggestion}) {
    const suffix = item.address.match(/(?:^|[\s,])([a-z0-9]{3}[\s-]*[a-z0-9]{4})\s*$/i);
    const postal = suffix && standaloneCode(suffix[1]) ? formatCode(suffix[1]) : '';
    const display = suffix && postal && (!item.eircode || item.eircode === postal)
        ? item.address.slice(0, suffix.index).replace(/[,\s]+$/, '') : item.address;
    const [main, ...rest] = (display || item.address).split(/,\s*/);
    const eircode = item.eircode || (display ? postal : '');
    return <>
        <span className="nb-option-main">
            <span>{main}</span>
            {eircode && <b className="nb-result-code">{eircode}</b>}
        </span>
        <span className="nb-option-detail">
            <span className={item.savedRecord ? 'nb-source-book' : 'nb-source-auto'}>
                {item.savedRecord ? 'Address book' : 'Autoaddress'}
            </span>
            {rest.join(', ')}
        </span>
    </>;
}
const outsideNotice = 'This address is outside our delivery area. Enter a different address or choose Collection.';

// 常见邮区仅用于排列建议，配送资格和运费以店铺的配送区列表为准。
const preferred = ['A91', 'A92', 'C15', 'A82', 'A83', 'A84', 'A85', 'A86'];
function rank(address: string) {
    const prefix = address.match(/A91|A92|C15|A82|A83|A84|A85|A86/i);
    return prefix ? preferred.indexOf(prefix[0].toUpperCase()) : preferred.length;
}

// 标题仅作检索输入，始终需要本站核验凭据。
function suggestions(data: any): Suggestion[] {
    if (!Array.isArray(data?.options)) throw new Error('Address search unavailable');
    return data.options
        .filter((entry: any) => typeof entry?.value === 'string' && typeof entry.link?.href === 'string')
        .map((entry: any) => ({address: entry.value, link: entry.link.href}))
        .sort((a: Suggestion, b: Suggestion) => rank(a.address) - rank(b.address));
}

// 两个输入框共用相同的本地查询和筛选。仅凭邮编搜索时，始终保留顾客的选择步骤。
async function searchBook(keywords: string, signal: AbortSignal, street = ''): Promise<Suggestion[]> {
    const {data} = await apiGet('/addressbooks', {keywords, limit: bookLimit}, {signal, cache: 'no-store'});
    if (signal.aborted) return [];
    const hasCode = standaloneCode(keywords);
    const items: unknown[] = Array.isArray(data?.items) ? data.items : [];
    const rows: Suggestion[] = [];
    for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue;
        const savedRecord = raw as Record<string, unknown>;
        const {address, eircode} = previousDelivery(savedRecord);
        // 店内旧记录没有有效邮编或包含矛盾邮编时，不占用下拉名额，仍可用外部联想搜索。
        const candidate = savedAddress(address, eircode, savedRecord);
        if (!candidate.address || !validCode(candidate.eircode) || candidate.savedCodes?.length) continue;
        if (hasCode && (candidate.eircode !== keywords ||
            (street && needsAddressReview(street, keywords, candidate)))) continue;
        if (rows.some(row => row.address === candidate.address && row.eircode === candidate.eircode)) continue;
        rows.push({address: candidate.address, eircode: candidate.eircode, savedRecord});
        if (rows.length === bookLimit) break;
    }
    return rows;
}

// 浏览器只直接请求固定的联想接口。任何候选链接都交给本站检查并获取详情。
async function autocomplete(params: URLSearchParams, signal: AbortSignal) {
    const response = await fetch('https://api.autoaddress.com/3.0/autocomplete?' + params, {
        signal, cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw new Error('Address search unavailable');
    return suggestions(await response.json());
}

export default function AutoAddressInput({label, draft, assessment, zones, onChange, restoring, onStep}: Props) {
    // 替换地址前暂存建议，顾客取消时保留刚输入的门牌和邮编。
    // 与联系人表单隔离。两个真正的搜索框不声明地址自动填充用途，标签仍与输入框一一关联。
    const queryId = useId();
    const lookupId = useId();
    const [result, setResult] = useState<DeliveryDraft | null>(null);
    const [proposal, setProposal] = useState<DeliveryDraft | null>(null);
    const [querying, setChecking] = useState(false);
    const [selectedLabel, setSelectedLabel] = useState('');
    const [codeChoices, setCodeChoices] = useState<Suggestion[]>([]);
    const [searchedCode, setSearchedCode] = useState('');
    const [previousCode, setPreviousCode] = useState('');
    const {address, code, zone, areas, outsideTown, matches: verified, mismatch, conflict, canCheck, enteredCodes, needsArea} = assessment;
    const [book, setBook] = useState<Suggestion[]>([]);
    const [matches, setMatches] = useState<Suggestion[]>([]);
    const [open, setOpen] = useState(false);
    const [current, setCurrent] = useState(-1);
    const [message, setMessage] = useState('');
    // 联想没有建议不等于验证失败。地址中已有完整邮编就直接引导核验，避免要求重复输入。
    const [suggestionNotice, setSuggestionNotice] = useState('');
    // 输入和选择共用一个可取消任务，旧结果不能覆盖之后填写的地址。
    const task = useRef<AbortController | null>(null);
    const timer = useRef<number | undefined>(undefined);
    const token = useRef<Promise<string> | null>(null);
    const input = useRef<HTMLInputElement>(null);
    const options = [...book, ...matches];
    const expanded = open && options.length > 0;
    const list = useRef<HTMLDivElement>(null);
    const [showBack, setShowBack] = useState(false);
    const [scrollable, setScrollable] = useState(false);
    // The parent keys this component by member. No storage across checkouts or accounts.
    const checkedChoices = useRef(new Map<string, CheckedChoice>());

    function jumpToGroup() {
        const node = list.current;
        const firstExternal = node?.children[book.length] as HTMLElement | undefined;
        if (!node || !firstExternal) return;
        input.current?.focus({preventScroll: true});
        setCurrent(-1);
        node.scrollTop = showBack ? 0 : firstExternal.offsetTop;
    }

    // Work with the space above the on-screen keyboard, including iOS visual viewport offsets.
    useLayoutEffect(() => {
        const node = list.current, field = input.current;
        if (!expanded || !node || !field) return;
        const viewport = window.visualViewport;
        let frame = 0;
        function fit(reveal: boolean) {
            if (!node || !field) return;
            const top = viewport?.offsetTop ?? 0;
            const bottom = top + (viewport?.height ?? window.innerHeight);
            let rect = field.getBoundingClientRect();
            const wanted = Math.min(290, node.scrollHeight + 2, Math.max(100, bottom - top - 155));
            if (reveal && bottom - rect.bottom - 12 < wanted && rect.top > top + 110) {
                const move = Math.min(rect.top - top - 110, wanted - (bottom - rect.bottom - 12));
                window.scrollBy({top: move, behavior: 'instant'});
                rect = field.getBoundingClientRect();
            }
            const below = bottom - rect.bottom - 12;
            const above = rect.top - top - 128;
            const flip = below < Math.min(145, node.scrollHeight) && above > below;
            node.classList.toggle('nb-open-up', flip);
            node.style.maxHeight = Math.max(44, Math.min(360, Math.floor(flip ? above : below))) + 'px';
            setScrollable(node.scrollHeight > node.clientHeight + 1);
        }
        let reveal = false;
        const schedule = (move: boolean) => {
            reveal ||= move;
            if (frame) return;
            frame = requestAnimationFrame(() => { frame = 0; fit(reveal); reveal = false; });
        };
        const resize = () => schedule(true);
        const scroll = () => schedule(false);
        // Appending suggestions after the customer starts reading must not move the page again.
        fit(!node.style.maxHeight);
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(scroll) : null;
        observer?.observe(node);
        window.addEventListener('resize', resize);
        window.addEventListener('scroll', scroll, {passive: true});
        viewport?.addEventListener('resize', resize);
        viewport?.addEventListener('scroll', scroll);
        return () => {
            observer?.disconnect();
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', resize);
            window.removeEventListener('scroll', scroll);
            viewport?.removeEventListener('resize', resize);
            viewport?.removeEventListener('scroll', scroll);
        };
    }, [expanded, options.length]);
    // 仅核对已保存且有唯一完整邮编的住址。手动修改和多个邮编冲突不触发自动查。
    const outside = clearlyOutside(draft.address, zones);
    const waiting = !!(!outside && draft.saved && address && draft.eircode && canCheck && !draft.autoChecked);
    const checking = waiting || querying;
    const step: AddressStep = checking ? 'checking' : proposal ? 'review' : result || codeChoices.length ? 'choose' :
        message && message !== outsideNotice && canCheck ? 'retry' : 'idle';
    useLayoutEffect(() => { onStep(step); }, [step, onStep]);
    const needsCheck = !outside && message !== outsideNotice && canCheck && !proposal && !result && !checking && !codeChoices.length;
    // 手工地址与邮编可以分栏填写。若顾客粘贴了含邮编的地址，不要求再抄一遍。
    const inlineCode = !draft.eircode.trim() && validCode(code) && !conflict;
    const codeChanged = !!previousCode && code !== previousCode && !verified;

    // 开始新操作时同时撤销计时器、候选列表和待确认地址，避免旧按钮继续生效。
    function reset() {
        window.clearTimeout(timer.current);
        task.current?.abort();
        setChecking(false);
        setProposal(null);
        setSelectedLabel('');
        setResult(null);
        setCodeChoices([]);
        setSearchedCode('');
        setPreviousCode('');
        setBook([]);
        setMatches([]);
        setCurrent(-1);
        setShowBack(false);
        setMessage('');
        setSuggestionNotice('');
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
                const params = new URLSearchParams({country: 'IE', address: keywords, token: session, limit: String(externalLimit)});
                return await autocomplete(params, signal);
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
        // 只调整完整邮编的格式，保留输入中的街址和门牌。编辑地址时撤销旧凭据和配送区。
        const query = standaloneCode(next) ? formatCode(next) : next;
        onChange({address: query, eircode: '', clearedCode: !!(draft.clearedCode || code || draft.verified)});
        if (query.trim().length < 3) return;
        const parsed = assessAddress({address: query, eircode: ''}, zones);
        if (parsed.conflict) return;
        const hasCode = validCode(parsed.code);
        const skipExternal = clearlyOutside(query, zones);
        const keywords = hasCode ? formatCode(parsed.code) : query.trim();
        const {signal} = task.current = new AbortController();
        // Suggestions only, even when a full Eircode has exactly one match. Never
        // insert a late book response above an option the customer is tapping.
        timer.current = window.setTimeout(() => {
            const local = new AbortController();
            const deadline = window.setTimeout(() => local.abort(), 1200);
            const cancel = () => local.abort();
            signal.addEventListener('abort', cancel, {once: true});
            const first = searchBook(keywords, local.signal, parsed.address)
                .catch((): Suggestion[] => [])
                .then(rows => {
                    if (!signal.aborted) setBook(rows);
                    return rows;
                }).finally(() => {
                    window.clearTimeout(deadline);
                    signal.removeEventListener('abort', cancel);
                });
            if (skipExternal) return;
            const external = search(keywords, signal).catch(() => null);
            void Promise.all([first, external]).then(([localRows, rows]) => {
                if (signal.aborted) return;
                setMatches((rows || []).slice(0, externalLimit));
                if (!localRows.length && !rows?.length) {
                    setSuggestionNotice(rows
                        ? 'No suggestions found. You can still enter your Eircode below.'
                        : 'Address suggestions are unavailable. Enter your Eircode below or choose Collection.');
                }
            });
        }, 170);
    }

    // 已核实的直接复用，待定的由本站明确返回 pending 后才自动查详情。
    const verifySaved = useEffectEvent(() => {
        if (!waiting || restoring) return;
        onChange({...draft, autoChecked: true});
        void resolve(undefined, code, true);
    });
    useEffect(() => {
        if (!waiting || restoring) return;
        const id = window.setTimeout(() => verifySaved(), 300);
        return () => window.clearTimeout(id);
    }, [draft, waiting, restoring]);

    async function resolve(item?: Suggestion, expectedCode = '', auto = false, skipBook = false) {
        if (item?.more) { item.more(); return; }
        const typedSearch = !auto && !item && !!expectedCode;
        // For an external choice use its own label, never the old destination.
        // Leave sibling options available if one postcode has several matches.
        if (item?.link && clearlyOutside(item.address, zones)) {
            reset();
            setOpen(false);
            if (codeChoices.length) {
                setCodeChoices(codeChoices);
                setSearchedCode(searchedCode);
            }
            setMessage(outsideNotice);
            if (draft.verified) onChange({address: draft.address, eircode: draft.eircode});
            return;
        }
        reset();
        setOpen(false);
        // 选中店内记录后走与结账回填相同的核验路径。不把地址簿里的旧记录直接当成通过。
        if (item && !item.link) {
            onChange(savedAddress(item.address, item.eircode, item.savedRecord));
            return;
        }
        // 开始核验新目的地时立即撤销上次成功状态，防止等待或失败期间继续付款。
        if (draft.verified) onChange({...draft, verified: undefined, proof: undefined, trustedLocal: undefined, addedUnit: undefined});
        if (!item && outside) return;
        setSearchedCode(expectedCode);
        const {signal} = task.current = new AbortController();
        // 详情查询超时后允许顾客自己重试或改自取，不能默认放行配送。
        let pending = false;
        const timedOut = () => {
            if (signal.aborted) return;
            task.current?.abort();
            setChecking(false);
            if (!auto || pending) setMessage('Address search timed out. Please retry or choose Collection.');
        };
        let timeout = window.setTimeout(timedOut, auto ? 5000 : 20000);
        setChecking(true);
        try {
            if (typedSearch && !address && !conflict && !skipBook) {
                const bookSignal = typeof AbortSignal.any === 'function'
                    ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : signal;
                const rows = await searchBook(expectedCode, bookSignal).catch(() => []);
                if (signal.aborted) return;
                if (rows.length) {
                    setCodeChoices([...rows, {
                        address: 'Search more addresses',
                        more: () => void resolve(undefined, expectedCode, false, true)
                    }]);
                    return;
                }
            }
            // 点外部联想时仅用该候选自身的街址和邮编查询本站，避免旧门牌或邮编串入新地址。
            // 已按指定邮编核验过后再选楼栋、单元时，直接跟随签名链接。
            const selected = item && !expectedCode ? savedAddress(item.address, '') : undefined;
            // Only a code in the current search text can constrain an initial choice.
            const typedCode = selected && inlineCode ? code : '';
            if (selected?.savedCodes?.length || (typedCode && selected?.eircode && selected.eircode !== typedCode)) {
                throw new Error('Different Eircode');
            }
            const candidate = selected && validCode(selected.eircode) ? assessAddress(selected, zones) : undefined;
            const direct = candidate?.hasStreet || candidate?.localityOnly ? selected : undefined;
            if (!item || direct) {
                const line = direct?.address ?? address;
                const pairCode = direct?.eircode ?? expectedCode;
                const check = await deliveryRequest({action: auto || candidate?.localityOnly ? 'local' : 'verify', address: line, code: pairCode}, signal);
                if (signal.aborted) return;
                if (check.hit === true) {
                    // 本站只证实当前输入，不用第三方数据覆盖街道、单元或手选的配送区。
                    if (!line || !check.proof?.trim()) throw new Error('Incomplete verification');
                    const unit = check.addedUnit;
                    if (unit && !line.startsWith(unit + ', ')) throw new Error('Inconsistent address result');
                    const street = unit ? line.slice(unit.length + 2) : line;
                    const next: DeliveryDraft = {
                        address: line, eircode: pairCode, verified: {address: street, eircode: pairCode},
                        town: check.town, addedUnit: unit, proof: check.proof, zoneChoice: direct ? undefined : draft.zoneChoice,
                        trustedLocal: 'trustedLocal' in check && check.trustedLocal === true && !unit
                    };
                    const checked = assessAddress(next, zones);
                    if (!checked.matches || !street) throw new Error('Inconsistent address result');
                    // 区域不一致时禁止自动通过。手动核验后仍需选择地址并确认新费用。
                    if (auto && zone && zone.id !== checked.zone?.id) return;
                    if (conflict || (direct && needsAddressReview(address, code, next))) setProposal(next);
                    else if (typedSearch) setResult(next);
                    else onChange(next);
                    return;
                }
                if (check.hit !== false) throw new Error('Incomplete verification');
                if (auto) {
                    if (check.pending !== true) return;
                    pending = true;
                    window.clearTimeout(timeout);
                    timeout = window.setTimeout(timedOut, 20000);
                }
            }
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
                // A code-only search may first reveal the town in the single result.
                if (clearlyOutside(item.address, zones)) {
                    setMessage(outsideNotice);
                    return;
                }
            }
            if (!item.link) throw new Error('Missing link');
            const lookupCode = selected?.eircode || typedCode || expectedCode;
            // 初选的完整邮编也约束后续楼栋/单元选择。明显冲突的候选不请求付费详情。
            if (lookupCode && !suggestionMatchesCode(item.address, lookupCode)) throw new Error('Different Eircode');
            const key = choiceKey(item);
            const previous = key && checkedChoices.current.get(key);
            // The server signs the final line, including any independently supplied unit.
            // A different Eircode or unit can never inherit a previous proof.
            let cached: CheckedChoice | undefined;
            if (previous && (!lookupCode || lookupCode === previous.found.eircode) &&
                reconcileUnit(address, previous.found).address === previous.destination) {
                cached = previous;
            }
            if (!cached) {
                const {result, proof} = await deliveryRequest({
                    action: 'lookup', link: item.link, address, code: lookupCode
                }, signal);
                if (signal.aborted) return;
                // 部分建议会先细分到楼栋或单元。遇到下一级选项时继续选择，直到返回完整详情。
                if (result.type !== 'lookup') {
                    const rows = suggestions(result);
                    if (!rows.length) throw new Error('Empty address');
                    if (lookupCode) {
                        setSearchedCode(lookupCode);
                        setCodeChoices(rows);
                    } else {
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
                if ((lookupCode && found.eircode !== lookupCode) || !suggestionMatchesCode(item.address, found.eircode)) {
                    throw new Error('Different Eircode');
                }
                if (!proof?.trim()) throw new Error('Incomplete verification');
                cached = {found, proof, destination: reconcileUnit(address, found).address};
                if (key && (!lookupCode || lookupCode === found.eircode)) {
                    checkedChoices.current.set(key, cached);
                }
            }
            const {found, proof} = cached;
            const next = {...reconcileUnit(address, found), proof};
            if (direct && needsAddressReview(direct.address, direct.eircode, found)) {
                setSelectedLabel(direct.address);
                setProposal(next);
                return;
            }
            if (expectedCode) {
                if (next.eircode !== expectedCode) throw new Error('Different Eircode');
                // A code can point to an entirely different house. Ask before
                // replacing even a single differing street or apartment number.
                // 即使邮编相同，门牌或公寓号有变化也要先展示对照，等待顾客接受。
                if (conflict || !address || needsAddressReview(address, code || expectedCode, next)) {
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
            const destination = expectedCode ? {...next, zoneChoice: draft.zoneChoice} : next;
            // 手工输入、粘贴或浏览器填入的值都只是搜索条件。即使只有一个匹配，也由顾客选择网站的结果。
            // 已明确选择的下拉候选无需二次选择。
            if (auto && zone && zone.id !== assessAddress(destination, zones).zone?.id) {
                setProposal(next);
                return;
            }
            if (typedSearch) setResult(destination);
            else onChange(destination);
        } catch (reason) {
            if (signal.aborted || (auto && !pending)) return;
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

    const selectedArea = result && assessAddress(result, zones);
    return (
        <div className="nb-delivery-fields">
            {checking && <p className="nb-saved-check" role="status">
                {draft.saved ? 'Checking your saved address…' : 'Looking up your address…'}
            </p>}
            {proposal && <p className="nb-address-warning" role="alert">
                {address ? 'Address and Eircode don’t match. Compare the addresses below.'
                    : 'Check the address we found for your Eircode below.'}
            </p>}
            {!outside && !checking && !proposal && !result && !verified && !conflict && !codeChoices.length && !message && (
                <p className="nb-saved-check" id="delivery-entry-hint">
                    {inlineCode ? <>We found <b>{code}</b> in your address. No need to enter it again.</>
                        : <>Search by street or enter your Eircode <b>only once</b> below. Choose your address from the results.</>}
                </p>
            )}
            {needsCheck && message && message !== outsideNotice && <p className="nb-address-warning" role="alert">We couldn’t verify your address. Check your house number and Eircode, then try again.</p>}
            <form className="relative nb-query-box" role="search" aria-label="Find a delivery address" autoComplete="off"
                  onBlur={event => {
                      if (!event.currentTarget.contains(event.relatedTarget)) {
                          setOpen(false);
                          setCurrent(-1);
                          setShowBack(false);
                      }
                  }}
                  onSubmit={event => event.preventDefault()}>
                <div className="nb-option-caption">
                    <Label htmlFor={queryId}>{label}</Label>
                    {expanded && matches.length > 0 && (book.length > 0 && scrollable ?
                        <button id="nb-address-jump" type="button" aria-controls="nb-address-list"
                                className={showBack ? 'nb-to-book' : 'nb-to-auto'}
                                onMouseDown={event => event.preventDefault()} onClick={jumpToGroup}>
                            <span>{showBack ? 'Address book · ' + book.length + ' ↑' : 'Autoaddress · ' + matches.length + ' ↓'}</span>
                        </button> :
                        <span className="nb-auto-count">Autoaddress · {matches.length}</span>)}
                </div>
                <Input id={queryId} data-nb-query="" ref={input} type="search" className="h-11" role="combobox"
                       autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
                       placeholder="Search by street or Eircode" value={draft.address}
                       aria-describedby="delivery-entry-hint address-guidance"
                       aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? 'nb-address-list' : undefined}
                       aria-activedescendant={expanded && current >= 0 ? 'nb-address-' + current : undefined}
                       onChange={event => change(event.target.value)}
                       onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
                       onKeyDown={event => {
                            if (event.key === 'Escape') { event.preventDefault(); setOpen(false); setCurrent(-1); setShowBack(false); return; }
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
                {expanded && <div ref={list} role="listbox" id="nb-address-list" aria-label="Address suggestions"
                                  onScroll={event => {
                                      const node = event.currentTarget;
                                      const first = node.children[book.length] as HTMLElement | undefined;
                                      const target = first && Math.min(first.offsetTop, node.scrollHeight - node.clientHeight);
                                      setShowBack(!!target && node.scrollTop >= target - 1);
                                  }}
                                  className="absolute top-full bg-white mt-1 shadow-sm rounded-sm left-0 w-full z-10 overflow-hidden">
                    {options.map((item, index) => (
                        <div key={index + ':' + item.address} role="option" aria-selected={index === current}
                             id={'nb-address-' + index} className="cursor-pointer aria-selected:bg-amber-100"
                             onMouseDown={event => event.preventDefault()}
                             onClick={() => void resolve(item)}>
                            <OptionText item={item}/>
                        </div>
                    ))}
                </div>}
            </form>

            <div id="address-guidance" role="status" aria-live="polite">
                {!outside && !checking && !proposal && !verified && !conflict && !message && !canCheck && (
                    <p className={draft.clearedCode && !code ? 'nb-code-cleared' : 'nb-code-help'}>
                        {draft.clearedCode && !code ? 'Address changed. The previous Eircode was cleared. ' : ''}
                        {code ? 'Enter all seven characters of your Eircode.'
                            : suggestionNotice ? suggestionNotice
                            : draft.saved ? 'Add the missing Eircode below so your driver can find you.'
                            : 'Select a suggestion to fill in the Eircode automatically.'}
                    </p>
                )}
                {!outside && conflict && !proposal && !checking && (
                    <div className="nb-code-cleared" id="postcode-warning">
                        <strong>These Eircodes don’t match.</strong> Verify the correct one before ordering or search for your address again.
                        <div className="nb-code-actions">
                            {enteredCodes.filter(validCode).map(value => (
                                <button key={value} type="button" className="nb-check-action" onClick={() => void resolve(undefined, value)}>
                                    Verify {value}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
                {!outside && !verified && !conflict && !code && address.length >= 3 && !checking && !expanded && !proposal && (
                    <button id="find-eircode" className="nb-search-again" type="button" onClick={() => {
                        input.current?.focus();
                        change(draft.address);
                    }}><Search size={16} aria-hidden/>Find my Eircode</button>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                <div className="space-y-2">
                    <Label htmlFor="city">Delivery Area</Label>
                    <select id="city" autoComplete="off" className="w-full h-11 px-2" value={needsArea ? '' : zone?.id ?? ''}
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
                <form role="search" aria-label="Look up an Eircode" autoComplete="off" className="space-y-2"
                      onSubmit={event => event.preventDefault()}>
                    <Label htmlFor={lookupId}>Eircode</Label>
                    <Input id={lookupId} data-nb-code="" type="search" inputMode="text" enterKeyHint="search"
                        autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false}
                        onKeyDown={event => {
                            if (event.key === 'Escape') event.preventDefault();
                            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                                event.preventDefault();
                                if (needsCheck) void resolve(undefined, code);
                            }
                        }}
                        className="h-11" placeholder={inlineCode ? code + ' · from address' : 'Your Eircode'} aria-invalid={mismatch || codeChanged}
                        aria-describedby={mismatch || codeChanged ? 'postcode-warning' : needsCheck ? 'verification-required' : 'address-guidance'}
                        value={draft.eircode}
                        onChange={event => {
                            reset();
                            setOpen(false);
                            const raw = event.target.value;
                            const value = validCode(raw) ? formatCode(raw) : raw;
                            // 大小写、空格等显示差异不改变目的地。邮编实质变化后原凭据撤销，改回也必须重新核验。
                            if (draft.verified && formatCode(value) === draft.verified.eircode) {
                                onChange({...draft, eircode: value});
                                return;
                            }
                            setPreviousCode(draft.verified?.eircode || previousCode);
                            // 首次填写邮编时保留同一地址下顾客已选的区域，换掉已验证的邮编后重新匹配。
                            onChange(draft.verified ? {address: draft.address, eircode: value} :
                                {...draft, eircode: value, savedCodes: undefined, saved: false});
                        }}/>
                </form>
            </div>
            {needsArea && !expanded && (
                <p className="nb-check-note">More than one area matches. Select your delivery area to confirm the fee.</p>
            )}
            {(mismatch || codeChanged) && !conflict && <p id="postcode-warning" role="alert" className="nb-check-note">
                This address was verified with {previousCode || draft.verified?.eircode}. Verify it again before ordering.
            </p>}
            {outside && !proposal && !result && !checking && !expanded &&
                <p className="nb-check-note" role="status">{outsideNotice}</p>}
            {!outside && message && !expanded && <p className="nb-check-note" role="status">{message}</p>}
            {assessment.ready && zone && <div className="nb-check-result" role="status">
                <CheckCircle2 size={18} aria-hidden/><span>Delivery address verified · {code}{draft.addedUnit && <small className="block">Your added detail, {draft.addedUnit}, will be sent to the driver.</small>}</span>
            </div>}
            {needsCheck && (
                <div className="nb-verify-required">
                    <div id="verification-required">
                        <strong>Verification required for delivery</strong>
                        <p>Your driver uses <b>{code}</b> to find you. Verify it matches your address before you can order.</p>
                    </div>
                    <button id="check-eircode" type="button" className="nb-check-action" aria-describedby="verification-required"
                            onClick={() => void resolve(undefined, code)}>
                        <MapPin size={17} aria-hidden/>Verify Eircode to continue
                    </button>
                </div>
            )}
            {result && <div className="nb-address-review" role="group" aria-labelledby="nb-result-title">
                <strong id="nb-result-title" role="status">Select your delivery address to continue</strong>
                {selectedArea?.zone && !selectedArea.needsArea && selectedArea.zone.id !== zone?.id && (
                    <p>Delivery area {selectedArea.zone.title} (€{Number(selectedArea.zone.fee).toFixed(2)})</p>
                )}
                <button id="select-lookup-address" type="button" className="nb-check-action"
                        onClick={() => {reset(); onChange(result);}}>
                    <MapPin size={18} aria-hidden/><span>{result.address}<b className="nb-result-code">{result.eircode}</b></span>
                </button>
            </div>}
            {codeChoices.length > 0 && <div className="nb-address-review">
                <strong>Choose your house or flat for {searchedCode}.</strong>
                {codeChoices.map((choice, i) => <button key={i} type="button" className="nb-check-action"
                    onClick={() => void resolve(choice, searchedCode)}>{choice.address}</button>)}
            </div>}
            {proposal && <div className="nb-address-review" id="review-lookup-address" tabIndex={-1} aria-labelledby="check-destination-title" role="group">
                <h4 id="check-destination-title">{address ? 'Check the house or flat number' : 'Is this your delivery address?'}</h4>
                {(address || enteredCodes.length > 0) && <><strong>{draft.saved ? 'Saved address' : 'Address entered'}</strong>
                    <p className="nb-previous-line">{address}</p>
                    {enteredCodes.some(value => value !== proposal.eircode) && <p>{enteredCodes.join(' / ')}</p>}</>}
                {selectedLabel && selectedLabel !== address && <><strong>Selected suggestion</strong><p>{selectedLabel}</p></>}
                <strong><MapPin size={17} aria-hidden/>{proposal.eircode} matches this address</strong>
                <p>{proposal.address}</p>
                <p className="nb-route-hint">Your driver follows the Eircode. Use this address only if it’s correct.</p>
                <button id="use-checked-address" type="button" className="nb-check-action"
                    onClick={() => {reset(); onChange(proposal);}}>Use matched address</button>
                <button type="button" className="nb-check-edit" onClick={() => {reset(); input.current?.focus();}}>Edit instead</button>
            </div>}
            {!outside && message !== outsideNotice && address && !zone && !needsArea && !expanded && !checking && !proposal && (
                <p className="nb-check-note" role="status">{assessment.areaReview ?
                    'Please check the street and town, or contact the shop to confirm the delivery area and fee.' :
                    outsideTown ? 'We couldn’t match this town to a delivery area.'
                        : 'Enter the town separately from the street name.'}
                    {' '}<a href="/delivery-areas" target="_blank" rel="noopener noreferrer">Check delivery areas</a></p>
            )}
            {zone && !assessment.hasStreet && !expanded && !checking && (
                <p className="nb-check-note">Add your house name or number and street.</p>
            )}
        </div>
    );
}
