// 顾客端在这里统一判断地址、Eircode 和配送区能否一起用于本次订单。后台仍按配送区编号计算运费，司机定位优先使用 Eircode。
import type {ShippingZone} from '@/types';

// 保存核验时的地址和邮编原值，后续改动任一项都要重新核对。
type Pair = {address: string; eircode: string};
export type DeliveryDraft = Pair & {
    proof?: string;
    trustedLocal?: boolean;
    verified?: Pair;
    town?: string;
    saved?: boolean;
    clearedCode?: boolean;
    savedCodes?: string[];
    addedUnit?: string;
    zoneChoice?: string;
};

// Avoid treating road names such as N51 Road or M50 Park as postcodes.
// Code format alone never establishes a verified destination.
// 识别粘贴在地址里的完整邮编，同时避免把道路编号与紧随其后的地名拼成邮编。
const embedded = /\b(?:[acdefhknprtvwxy][\s–—-]*\d[\s–—-]*\d|d6w)(?!\s+park\b)(?:[\s–—-]*[acdefhknprtvwxy0-9]){4}\b/gi;
// An incomplete or mistyped suffix left in a pasted address is still a
// postcode attempt. It must not be used for navigation.
// 保留不完整的邮编片段供界面提示，防止缺少字符时误走无码流程。
const partialCode = /\b(?:[acdefhknprtvwxy][\s–—-]*\d[\s–—-]*\d|d6w)(?!\s+(?:r\.?d|road|park|st|street|way|ave|lane)\b)(?:[\s–—-]*[a-z0-9]){0,7}(?=[\s.]*(?:(?:ireland|éire|eire|ie)\.?\s*)?(?:,|$))/i;
const codeShape = /^(?:[ACDEFHKNPRTVWXY]\d{2}|D6W)[ACDEFHKNPRTVWXY0-9]{4}$/;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const compact = (value: string) => value.replace(/[\s–—-]+/g, '').toUpperCase();
// 仅统一有效格式的空格和大小写，输入有误时保留原文方便顾客修改。
export function formatCode(value: string) {
    const raw = compact(value);
    return codeShape.test(raw) ? raw.slice(0, 3) + ' ' + raw.slice(3) : text(value);
}
const codesIn = (address: string) => [...new Set((address.match(embedded) ?? []).map(formatCode))];
// 收货地址和邮编分字段提交，清理完整邮编时仍要保留房号、楼名和街道。
const streetOnly = (address: string) => address.replace(embedded, '').split(',')
    .map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean).join(', ')
    // The existing Laravel delivery check expects the literal zone name.
    // Only translate a terminal locality, never a building or road prefix.
    .replace(/(^|, )Droichead [ÁA]tha(?=(?:, (?:(?:Co\.?|County) )?(?:Louth|Meath))?(?:, (?:Ireland|Éire|IE))?$)/iu,'$1Drogheda');

// Saved addresses can predate validation. Keep conflicting codes visible.
// 历史订单和地址簿可能早于现行核验规则。回填后仍须查询，不能直接沿用旧配送资格。
export function savedAddress(address: unknown, postcode: unknown, record: Record<string, unknown> = {}): DeliveryDraft {
    const line = text(address);
    const codes = codesIn(line);
    const eircode = formatCode(text(postcode)) || codes[0] || '';
    // 同时收集分行地址、格式化地址和各代邮编字段。发现不同的码时提供选择，防止首选字段掩盖冲突。
    const alternatives = [...new Set([eircode, ...codes, ...codesIn(text(record.formatted_address)),
        ...codesIn(text(record.address_line_1)), ...codesIn(text(record.address_line_2)), ...codesIn(text(record.state)),
        ...[record.eircode, record.postal_code, record.postalcode, record.postcode].map(v => formatCode(text(v)))].filter(Boolean))];
    return {address: codes.length === 1 && codes[0] === eircode ? streetOnly(line) : line,
        eircode: eircode || alternatives[0] || '', saved: !!(line || alternatives.length),
        savedCodes: alternatives.length > 1 ? alternatives : undefined};
}

// Current and pre-migration account records share the same checkout.
// 兼容旧账号的数据结构。字段回退顺序只决定初始显示，不能取代对历史冲突的检查。
export function previousDelivery(saved: Record<string, unknown>) {
    const address = text(saved.address) || text(saved.formatted_address) ||
        [saved.address_line_1, saved.address_line_2, saved.city, saved.state].map(text).filter(Boolean).join(', ');
    return {address, eircode: text(saved.eircode) || text(saved.postal_code) || text(saved.postalcode) || text(saved.postcode)};
}

// 解析爱尔兰地址详情。地址建议的标题不能单独作为门牌与邮编匹配的依据。
export function fromLookup(data: {label?: unknown; postcode?: {value?: unknown}; city?: {value?: unknown}; country?: {iso?: unknown; value?: unknown}}): DeliveryDraft {
    const country = text(data?.country?.iso).toUpperCase();
    const countryName = text(data?.country?.value);
    if ((country && !/^(?:IE|IRL)$/.test(country)) ||
        (!country && countryName && !/^(?:IE|IRL|Ireland|Republic of Ireland|Éire|Eire)$/i.test(countryName))) throw new Error('Outside Ireland');
    const line = Array.isArray(data?.label) ? data.label.flat().map(text).filter(Boolean).join(', ') : '';
    const eircode = formatCode(text(data?.postcode?.value));
    const address = streetOnly(line);
    // An invalid code still present in the provider label must not travel
    // alongside the valid postcode field. Keep unit and route identifiers.
    // 完整邮编已抽离，剩余正文若还含异常码，需要重新选择结果，以免订单正文与导航信息矛盾。
    const strayCode = /(?:^|[\s,])(?:[acdefhknprtvwxy]\d\d|d6w)(?!\s+(?:park|road|court|lane|way|place|avenue|drive|view)\b)[\s–—-]*[a-z0-9]{4}(?=\s*(?:,|$))/i;
    if (!address || strayCode.test(address) || (eircode && !codeShape.test(compact(eircode))) ||
        codesIn(line).some(code => code !== eircode)) throw new Error('Inconsistent address result');
    const pair = {address, eircode};
    return { ...pair, town: text(data.city?.value), verified: eircode ? pair : undefined };
}

// An extra flat number is useful to the driver when the provider only lists
// the building. Never replace a different flat number returned by the provider.
const unitPrefix = /^(?:apartment|apt|flat|unit|suite|room)\.?\s+#?(?:[a-z]{0,2}\d{1,5}[a-z]?|[a-z])$/i;
const compareStreet = (line: string) => streetOnly(line).replace(/[.,\s]+/g,' ').trim().toLowerCase();
// Compare the local county aliases only for the same complete Eircode.
// A selected address without that evidence still requires explicit review.
function sameBuilding(a: string, b: string, matchedCode=false) {
    const parts = (line: string) => {
        const folded = compareStreet(line);
        const name = /\b(?:unit|apt|apartment|flat|suite|room|block|floor|building|house|lodge|cottage|door) (?:ie|irl|ireland|éire|eire)$/.test(folded)
            ? folded : folded.replace(/ (?:republic of ireland|ireland|éire|eire|irl|ie)$/, '');
        const county = / (?:(?:county|co) )?(louth|meath)$/.exec(name);
        const base = county ? name.slice(0, county.index) : name;
        if (!/\p{L}{2}/u.test(base) || /\b(?:unit|apt|apartment|flat|suite|room|block|floor|building|house|lodge|cottage|door|county|co|lh|mh|louth|meath)$/.test(base)) return {base:name};
        return {base,county:county?.[1]};
    };
    const x = parts(a), y = parts(b);
    return x.base === y.base && (matchedCode || !x.county || !y.county || x.county === y.county);
}

// 建议条目上若显示邮编，详情返回的码也必须与它一致。
export function suggestionMatchesCode(label: string, code: string) {
    return codesIn(label).every(value => value === code);
}

// 街道关键词可以由建议补全。顾客已明确填写门牌、楼号或邮编时，目的地变化需要本人确认。
export function needsAddressReview(typed: string, code: string, next: DeliveryDraft) {
    if (code && formatCode(code) !== next.eircode) return true;
    if (codesIn(typed).some(c=>c!==next.eircode)) return true;
    const line = streetOnly(typed);
    // A broad search like "West Street" is completed by choosing a full
    // suggestion. A precise destination must not be changed without consent.
    return !!line && (!!code || /[\d,]|\b(?:apartment|apt|flat|unit|suite|room|block)\b/i.test(line)) &&
        !sameBuilding(line, next.address, validCode(next.eircode) &&
            (formatCode(code)===next.eircode || codesIn(typed).includes(next.eircode)));
}

// 仅在同一栋楼且服务商未给出房号时保留顾客补填的单元号。该补充信息单独标记给司机。
export function reconcileUnit(typed: string, result: DeliveryDraft): DeliveryDraft {
    const [unit, ...rest] = streetOnly(typed).split(', ');
    if (!result.verified || !unitPrefix.test(unit) || !rest.length ||
        /\b(?:apt|flat|apartment|unit|suite|room)\b/i.test(result.address) ||
        !sameBuilding(rest.join(', '), result.address)) return result;
    return {...result, address: unit + ', ' + result.address, addedUnit: unit};
}

export const validCode = (code: string) => codeShape.test(compact(code));

// Compare place names on a separate copy. Keep the delivery label intact.
const fold = (s: string) => s.toLowerCase().replace(/\p{M}+/gu,'')
    .replace(/á/g,'a').replace(/é/g,'e').replace(/í/g,'i').replace(/ó/g,'o').replace(/ú/g,'u')
    .replace(/’/g,"'").replace(/[\s.\u2010-\u2014-]+/g,' ').trim()
    .replace(/(^|[^\p{L}\p{N}'])droichead atha(?![\p{L}\p{N}'])/gu,'$1drogheda');
const country = /(?:^| )(?:(?:republic of )?ireland|ie|irl|eire)$/;
const county = /(?:^| )(?:(?:county|co) )?(?:louth|meath|lh|mh)$/;
const streetType = /^(?:roads?|r ?(?:\/ ?)?ds?|street|st|avenue|ave|av|drive|dr|lane|ln|boulevard|blvd|terrace|tce|crescent|cres|quay|by ?pass|parade)$/;
const siteType = /^(?:park|pk|court|ct|way|place|pl|square|sq|close|cl|gardens|gdns|grove|heights|hts|view|green|walk|villas|estate|mews|hill|bridge|apartments?|apts?|business (?:park|cent(?:re|er))|retail park|shopping cent(?:re|er)|industrial estate|houses?|woods?|lodge|flats?|block|buildings?|hall|plaza|manor|grange|glen|village|school|hotel|hospital|college|station|valley|rise|row|gate|lawn|lawns)$/;
const qualifier = /(?:^| )(?:village|north|south|east|west|upper|lower|town cent(?:re|er))$/;
const street = / (?:roads?|r ?(?:\/ ?)?ds?|street|st|avenue|ave|av|drive|dr|lane|ln|boulevard|blvd|terrace|tce|crescent|cres|quay|by ?pass|parade)$/;
const zoneCode = /(?<![\p{L}\p{N}])(?:[acdefhknprtvwxy]\d\d|d6w)(?!\s+park\b)(?:[\s–—-]*[acdefhknprtvwxy0-9]){4}(?![\p{L}\p{N}])/giu;
export function zoneCents(value: unknown): number | undefined {
    if (typeof value !== 'number' && typeof value !== 'string') return;
    const m = /^(\d{1,5})(?:\.(\d{1,2})0*)?$/.exec(String(value));
    if (m) return Number(m[1])*100 + Number((m[2] ?? '').padEnd(2,'0'));
}

// Shared by the checkout and its server-side order gate. Eircode, provider
// city, list order and the remembered choice cannot lower a matched fee.
function destinations(line: string, zones: ShippingZone[], choice?: string, town?: string) {
    const none = {areas: [] as ShippingZone[], zone: undefined, detail: '', tie: false, areaReview: false};
    if (!Array.isArray(zones) || !zones.length || zones.length > 1000 ||
        line.length > 1024 || new TextEncoder().encode(line).length > 1024 ||
        /[\x00-\x1f\x7f<>@]|\p{Cf}|https?:\/\//iu.test(line)) return none;
    const parts = line.split(zoneCode);
    if (parts.length > 2 || (parts.length === 2 && fold(parts[1]).replace(/^[ ,]+|[ ,]+$/g,'').replace(country,''))) return none;
    const prices = new Map<string,number>(), ids = new Set<number>();
    for (const z of zones) {
        const name = fold(text(z?.title)), fee = zoneCents(z?.fee);
        if (!name || name.includes(',') || !Number.isSafeInteger(z.id) || z.id < 1 || ids.has(z.id) ||
            fee === undefined || (prices.has(name) && prices.get(name) !== fee)) return none;
        ids.add(z.id);
        prices.set(name,fee);
    }
    // Laravel requires the literal tariff title in the shipping address.
    // Recognise a known spelling gap for review, never rewrite the destination.
    const checkBellewstown = prices.has('bellowstown') && !prices.has('bellewstown');
    // Only the locality parser knows this alias. Keep the delivery label, proof
    // and tariff intact. A dedicated tariff wins if the shop adds one later.
    const great = 'donacarney great';
    const alias = prices.has('donacarney') && !prices.has(great);
    const village = 'tullyallen village';
    const villageAlias = prices.has('tullyallen') && !prices.has(village);
    const canonical = (name: string) => villageAlias && name === village ? 'tullyallen' :
        alias && name === great ? 'donacarney' : name;
    const names = [...prices.keys(), ...(checkBellewstown ? ['bellewstown'] : []), ...(alias ? [great] : [])]
        .sort((a,b) => b.length-a.length);
    const hits = new Set<string>();
    const tailName = (s: string) => names.find(n => s === n || s.endsWith(' '+n));
    const beforeTowns = (part: string) => {
        for (let name = tailName(part); name; name = tailName(part)) {
            part = part.slice(0,-name.length).trimEnd();
        }
        return part;
    };
    const segments: string[] = [];
    let villageIndex = -1;
    for (const raw of parts[0].split(',')) {
        // Only a whole locality segment can mean Tullyallen. Keep longer road,
        // estate and building names intact, and preserve a separate shop tariff.
        const segment = fold(raw).replace(country,'').replace(county,'');
        const part = segment === village ? canonical(segment) : segment;
        if (!part) continue;
        const prior = segments[segments.length-1];
        // A punctuation split in "7 Slane, Rd., Drogheda" does not make Slane a town.
        if (prior && tailName(prior)) {
            const suffix = beforeTowns(part);
            const splitAlias = (alias && tailName(prior) === great) || villageIndex === segments.length-1;
            if (tailName(prior) === 'tullyallen' && /^village(?: |$)/.test(suffix)) {
                if (!streetType.test(suffix.slice('village '.length))) return {...none,areaReview:true};
                segments[segments.length-1] += ' '+part;
                continue;
            }
            if (streetType.test(suffix) || (splitAlias && streetType.test(suffix
                .replace(/^(?:upper|lower|old|new|link|bypass|main) /,'').replace(/ (?:north|south|east|west|upper|lower)$/,'')))) {
                segments[segments.length-1] += ' '+part;
                continue;
            }
            if (siteType.test(suffix) || suffix.search(qualifier)===0) return {...none,areaReview:true};
        }
        if (segment === village) villageIndex = segments.length;
        segments.push(part);
    }
    const uncertain = new Set<string>();
    const position = new Map<string,number>();
    let offset = 0;
    const detail = segments.map(part => {
        const start = offset;
        offset += part.length+1;
        // Peel consecutive complete localities only. In "Donore Road Drogheda"
        // the road stays intact and cannot compete with the actual town.
        while (part) {
            const place = tailName(part);
            if (!place || street.test(place)) break;
            if (/(?:^| )(?:bothar|sraid|lana|ascaill) $/.test(part.slice(0,-place.length))) break;
            if (alias && place === great && /(?:^| )(?:upper|lower|north|south|east|west|old|new) $/.test(part.slice(0,-place.length))) {
                uncertain.add(great);
                break;
            }
            const key = canonical(place);
            hits.add(key);
            // Towns are peeled from the end. Use their position in this
            // address, not the order of the tariff or the order of detection.
            position.set(key,Math.max(position.get(key) ?? -1,start+part.length-place.length));
            part = part.slice(0,-place.length).trimEnd();
        }
        const q = part.search(qualifier);
        const maybe = q>0 ? tailName(part.slice(0,q)) : undefined;
        if (maybe) uncertain.add(canonical(maybe));
        return part;
    }).join(',');
    if ([...uncertain].some(name => !hits.has(name))) return {...none,areaReview:true};
    if (checkBellewstown && hits.has('bellewstown')) return {...none,areaReview:true};
    // A provider town must be an independent locality in the address. It may
    // corroborate the label; it cannot overrule another higher-price place.
    const supplied = fold(text(town)).replace(/,\s*(?:(?:co|county) )?(?:meath|louth|ireland|ie|eire)$/u,'');
    if (!hits.size || (supplied && !hits.has(canonical(supplied)))) return none;
    const highest = Math.max(...[...hits].map(n => prices.get(n)!));
    const top = new Map<string,ShippingZone>();
    for (const z of zones) {
        const name = fold(z.title);
        if (!hits.has(name) || prices.get(name) !== highest) continue;
        // Same-name, same-fee aliases represent a single locality. Preserve
        // the actual selected ID whenever the tariff contains that ID.
        if (!top.has(name) || String(z.id) === choice) top.set(name,z);
    }
    const areas = [...top.values()];
    const zone = areas.find(item => String(item.id) === choice) ?? areas.reduce((last,item) =>
        position.get(fold(item.title))! > position.get(fold(last.title))! ? item : last);
    return {areas, zone, detail, tie: areas.length>1 && !zone, areaReview:false};
}

// R9.7. Route only recognisable, complete, out-of-area town fields to
// manual review. No inference from the Eircode, county, or a failed search.
// Keep this independent of authorization and prices. The tariff remains authoritative.
const outsideTowns = new Set([
    'ardee','ashbourne','balbriggan','castlebellingham','dundalk','gormanston',
    'grangebellew','kentstown','navan','rathkenny','stamullen','stamullin',
    'tallanstown','togher','trim','dublin','dublin 20','mallow','cork','ballina','kill'
]);
export function clearlyOutside(line: string, zones: ShippingZone[]): boolean {
    if (!Array.isArray(zones) || !zones.length || zones.length > 1000 ||
        typeof line !== 'string' || line.length > 1024 || /[\x00-\x1f<>@]|\p{Cf}/u.test(line)) return false;
    const tokens = line.split(zoneCode);
    if (tokens.length > 2 || (tokens.length === 2 && !/^[ ,.]*(?:ireland|éire|eire|ie|irl)?[ ,.]*$/iu.test(tokens[1]))) return false;
    const parts = tokens[0].replace(/[,. ]+$/u,'').split(',').map(fold);
    if (parts.some(s => !s)) return false;
    if (/^(?:(?:republic of )?ireland|ie|irl|eire)$/.test(parts[parts.length-1])) parts.pop();
    const region = parts[parts.length-1] || '';
    if (/^(?:(?:county|co) (?:meath|louth|dublin|kildare|mayo|cork)|meath|louth|lh|mh)$/.test(region)) parts.pop();
    const town = parts[parts.length-1];
    if (!outsideTowns.has(town) || (town==='kill' && !/^(?:county|co) kildare$/.test(region)) ||
        (town==='ballina' && !/^(?:county|co) mayo$/.test(region))) return false;
    if (parts.length>1 && /(?:^| )(?:bothar|sraid|lana|ascaill|apt|apartment|unit|suite|flat|building|house|block|room)$/.test(parts[parts.length-2])) return false;
    const prices=new Map<string,number>(),ids=new Set<number>();
    for (const z of zones) {
        const name=fold(text(z?.title)), fee=zoneCents(z?.fee);
        if (!name || name.includes(',') || !Number.isSafeInteger(z.id) || z.id < 1 || ids.has(z.id) ||
            fee===undefined || (prices.has(name) && prices.get(name)!==fee)) return false;
        ids.add(z.id); prices.set(name,fee);
    }
    if (prices.has(town) || (/^stamull[ei]n$/.test(town) && (prices.has('stamullin') || prices.has('stamullen')))) return false;
    const found=destinations(line,zones);
    return !found.areaReview && !found.zone && !found.areas.length;
}

export function assessAddress(draft: DeliveryDraft, zones: ShippingZone[], trustedLocal = false) {
    const address = streetOnly(draft.address);
    const embeddedCodes = codesIn(draft.address);
    // A unit such as “Apt A12” is not a partial postcode. Keep the
    // original address intact, including any number a driver will need.
    // 识别残缺邮编前先排除带标签的公寓编号，避免把 Apt A12 当成邮编开头。
    const forCodeCheck = address.replace(/\b(?:apt|apartment|unit|flat|suite|room|block|no)\.?\s+[a-z]\s*\d\d(?=\s*(?:,|$))/gi, '');
    const code = formatCode(draft.eircode) || embeddedCodes[0] || text(forCodeCheck.match(partialCode)?.[0]);
    const {areas,zone,detail,tie,areaReview} = destinations(draft.address,zones,draft.zoneChoice,draft.town);
    const outsideTown = !!text(draft.town) && !areas.length;
    // An apartment identifier alone cannot locate a building within a town.
    const unitOnly = /^(?:(?:apt|apartment|unit|flat|suite|room|block|no|number)\.?\s*)?#?\s*(?:\d+[a-z]?|[a-z]\d*)\.?$/i;
    // 只有城镇、郡名或楼内房号时，司机仍无法确定是哪栋楼，需补充完整地址。
    const localityOnly = areas.length>0 && detail.split(',').every(part => !part.trim());
    const street = areas.length>0 && detail.split(',').some(part => /\p{L}/u.test(part) && !unitOnly.test(part.trim()));
    // The existing map job only uses the street when there is no Eircode.
    // These characters can truncate its query. Let the customer choose new wording.
    const unsafeForMap = !code && /[#&+]/.test(address);
    const enteredCodes = [...new Set([...embeddedCodes, ...(draft.savedCodes ?? []), code].filter(Boolean))];
    const conflict = enteredCodes.length > 1;
    const validUnit = !draft.addedUnit || unitPrefix.test(draft.addedUnit);
    const verifiedLine = draft.verified ? (draft.addedUnit ? draft.addedUnit + ', ' : '') + draft.verified.address : '';
    // 核对完整地址、附加房号和邮编，确保验证后的内容仍与当前准备提交的目的地相符。
    const matches = validCode(code) && !conflict && validUnit && verifiedLine === address && draft.verified?.eircode === code;
    // A provider pin or a valid code alone cannot establish a locality-only
    // destination. The order gate supplies the flag from the signed receipt.
    const local = trustedLocal === true || (draft.trustedLocal === true && !!draft.proof?.trim());
    const localityProof = !street && local && localityOnly && matches && !draft.addedUnit;
    const hasStreet = street || localityProof;
    const mismatch = conflict || (!!draft.verified && !matches);
    const canCheck = !!code && codeShape.test(compact(code)) && !matches && !conflict;
    const needsArea = !!matches && tie;
    const ready = !!zone && hasStreet && matches && !needsArea;
    return {address, code, zone, areas, outsideTown, areaReview, hasStreet, localityOnly, localityProof, unsafeForMap, matches, mismatch, conflict,
        enteredCodes, canCheck, needsArea, ready};
}
