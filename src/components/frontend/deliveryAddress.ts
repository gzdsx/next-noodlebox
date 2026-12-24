// 顾客端在这里统一判断地址、Eircode 和配送区能否一起用于本次订单。后台仍按配送区编号计算运费，司机定位优先使用 Eircode。
import type {ShippingZone} from '@/types';

// 保存核验时的地址和邮编原值，后续改动任一项都要重新核对。
type Pair = {address: string; eircode: string};
export type DeliveryDraft = Pair & {
    proof?: string;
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
// Only ignore a trailing country and a missing county when comparing the
// same building. Two explicitly different counties are never equivalent.
// 比较同一栋楼时允许一方省略郡名，双方都写了郡名时必须一致。
function sameBuilding(a: string, b: string) {
    const parts = (line: string) => {
        const name = compareStreet(line).replace(/ (?:ireland|éire|eire|ie)$/, '');
        const county = / (?:(?:county|co) )?(louth|meath)$/.exec(name);
        return {base: county ? name.slice(0, county.index) : name, county: county?.[1]};
    };
    const x = parts(a), y = parts(b);
    return x.base === y.base && (!x.county || !y.county || x.county === y.county);
}

// 建议条目上若显示邮编，详情返回的码也必须与它一致。
export function suggestionMatchesCode(label: string, code: string) {
    return codesIn(label).every(value => value === code);
}

// 街道关键词可以由建议补全。顾客已明确填写门牌、楼号或邮编时，目的地变化需要本人确认。
export function needsAddressReview(typed: string, code: string, next: DeliveryDraft) {
    if (code && formatCode(code) !== next.eircode) return true;
    const line = streetOnly(typed);
    // A broad search like "West Street" is completed by choosing a full
    // suggestion. A precise destination must not be changed without consent.
    return !!line && (!!code || /[\d,]|\b(?:apartment|apt|flat|unit|suite|room|block)\b/i.test(line)) &&
        !sameBuilding(line, next.address);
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

// Exclude names used as streets or as parts of another word. The same
// locality may also appear later as the actual town ("Slane Road, Slane").
const word = /[\p{L}\p{N}'’]/u;
const streetSuffix = /^[\s.-]+(?:(?:upper|lower|old|new|link|bypass|main)\s+)?(?:road|r\.?\s?d|street|st|avenue|ave|av|drive|dr|lane|ln|park|pk|court|ct|way|place|pl|square|sq|terrace|tce|close|crescent|cres|gardens|grove|heights|view|green|walk|villas|estate|mews|quay|hill|bridge|by[ -]?pass|apartments?|apts?|business (?:park|cent(?:re|er))|retail park|shopping cent(?:re|er)|industrial estate)\b/i;
// 逐次检查地名边界及道路后缀。例如 Drogheda Road, Duleek 按 Duleek 计费，不能被路名抢先匹配。
function isLocality(line: string, title: string) {
    if (!title) return false;
    for (let at = line.indexOf(title); at !== -1; at = line.indexOf(title, at + title.length)) {
        const after = line.slice(at + title.length);
        if (!word.test(line[at - 1] ?? '') && !word.test(after[0] ?? '') && !streetSuffix.test(after)) return true;
    }
    return false;
}

export function assessAddress(draft: DeliveryDraft, zones: ShippingZone[]) {
    const address = streetOnly(draft.address);
    const embeddedCodes = codesIn(draft.address);
    // A unit such as “Apt A12” is not a partial postcode. Keep the
    // original address intact, including any number a driver will need.
    // 识别残缺邮编前先排除带标签的公寓编号，避免把 Apt A12 当成邮编开头。
    const forCodeCheck = address.replace(/\b(?:apt|apartment|unit|flat|suite|room|block|no)\.?\s+[a-z]\s*\d\d(?=\s*(?:,|$))/gi, '');
    const code = formatCode(draft.eircode) || embeddedCodes[0] || text(forCodeCheck.match(partialCode)?.[0]);
    const lower = address.toLowerCase();
    // Never use an Eircode prefix to infer a fee. Preserve the shop's
    // ordering for multiple locality matches and use only IDs in its list.
    const town = text(draft.town).toLowerCase().replace(/\s+/g, ' ').replace(/^droichead [áa]tha\b/u,'drogheda')
        .replace(/,\s*(?:(?:co\.?|county)\s+)?(?:meath|louth|ireland|ie|éire|eire)\.?$/u, '');
    // 只能从店铺返回的配送区选择。Eircode 前三位和搜索建议顺序都不能用于推算费用。
    const localities = zones.filter(zone => isLocality(lower, text(zone.title).toLowerCase()));
    // A provider town must agree with the label and our coverage. A previous
    // manual choice may still apply when the provider supplied no town.
    // 详情明确给出城镇时，地址和费表必须同时匹配该镇。旧的手选区不得覆盖这次查询结果。
    const areas = town ? localities.filter(item => text(item.title).toLowerCase() === town) : localities;
    const outsideTown = !!town && !areas.length;
    const zone = areas.find(item => String(item.id) === draft.zoneChoice) ?? areas[0];
    const detail = localities.reduce((line, item) => line.split(item.title.toLowerCase()).join(''), lower)
        .replace(/\b(?:(?:co\.?|county)\s+)?(?:louth|meath|ireland|irl|ie|eire)\b/gu, '')
        .replace(/(?:\b(?:co|county)\b|éire)/gu, '');
    // An apartment identifier alone cannot locate a building within a town.
    const unitOnly = /^(?:(?:apt|apartment|unit|flat|suite|room|block|no|number)\.?\s*)?#?\s*(?:\d+[a-z]?|[a-z]\d*)\.?$/i;
    // 只有城镇、郡名或楼内房号时，司机仍无法确定是哪栋楼，需补充完整地址。
    const hasStreet = !!zone && detail.split(',').some(part => /\p{L}/u.test(part) && !unitOnly.test(part.trim()));
    // The existing map job only uses the street when there is no Eircode.
    // These characters can truncate its query. Let the customer choose new wording.
    const unsafeForMap = !code && /[#&+]/.test(address);
    const enteredCodes = [...new Set([...embeddedCodes, ...(draft.savedCodes ?? []), code].filter(Boolean))];
    const conflict = enteredCodes.length > 1;
    const validUnit = !draft.addedUnit || unitPrefix.test(draft.addedUnit);
    const verifiedLine = draft.verified ? (draft.addedUnit ? draft.addedUnit + ', ' : '') + draft.verified.address : '';
    // 核对完整地址、附加房号和邮编，确保验证后的内容仍与当前准备提交的目的地相符。
    const matches = validCode(code) && !conflict && validUnit && verifiedLine === address && draft.verified?.eircode === code;
    const mismatch = conflict || (!!draft.verified && !matches);
    const canCheck = !!code && codeShape.test(compact(code)) && !matches && !conflict;
    // A verified Eircode drives navigation. A delivery quote or a saved zone is
    // not evidence that the street and code still describe the same building.
    // Preserve the site's provisional quote while typing. When the provider
    // returns no town and multiple distinct zones, ask before charging.
    // 多个不同区名都匹配时，必须由顾客明确选择有效区域。重复配置的同名区不额外弹出选择。
    const needsArea = !!matches && new Set(areas.map(item => item.title.trim().toLowerCase())).size > 1 &&
        !areas.some(item => String(item.id) === draft.zoneChoice);
    const ready = hasStreet && matches && !needsArea;
    return {address, code, zone, areas, outsideTown, hasStreet, unsafeForMap, matches, mismatch, conflict,
        enteredCodes, canCheck, needsArea, ready};
}
