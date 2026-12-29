// 用于比对，不改写顾客地址。仅收录已核对的当地双语名称，不用一般翻译猜测路名。
// logainm.ie/en/167/omnisub/SR、sraidainm.ie/en/1401915、Meath County Council (R150)。
const localNames = new Map([
    ['sraid san labhras', 'saint laurence street'],
    ['ascaill dhun uabhair', 'donore avenue'],
    ['bothar dhun uabhair', 'donore road'],
    ['ascaill na boinne', 'boyne avenue'],
    ['ascaill na comhdhala', 'congress avenue'],
    ['bothar na teamhrach', 'tara road'],
    ['droichead atha', 'drogheda'],
]);
const plain = (s: string) => s.normalize('NFD').replace(/\u0301/g, '');
const suffixes = new Map([
    ['av', 'avenue'], ['ave', 'avenue'], ['rd', 'road'], ['st', 'street'],
    ['ln','lane'], ['ct','court'], ['pk','park'], ['pl','place'],
    ['tce','terrace'], ['terr','terrace'], ['sq','square'], ['cres','crescent'],
]);
const house = /^\d+[a-z]?(?:[-/]\d+[a-z]?)*$/;
const unitLabel = /^(?:unit|apt|apartment|flat|suite|room|block|floor)$/;

export function normalizeAddress(line: string): string {
    if (typeof line !== 'string') return '';
    const words = line.normalize('NFC').toLowerCase().replace(/[’‘]/g, "'")
        .replace(/(^|[\s,])(co|ave?|rd|st|apt|ln|ct|pk|pl|tce|terr|sq|cres|dr|mt)\.(?=[\s,]|$)/g, '$1$2')
        .trim().split(/[\s,]+/).filter(Boolean);
    const out: string[] = [];
    for (let i = 0; i < words.length; i++) {
        const word = words[i], prev = words[i-1] || '';
        // 不能把 Unit AV 或 Block St 的编号解释成道路类型。
        if (unitLabel.test(prev)) {
            out.push(word);
            continue;
        }
        const three = words.slice(i, i + 3).join(' ');
        const two = words.slice(i, i + 2).join(' ');
        const name = localNames.get(plain(three)) || localNames.get(plain(two));
        if (name) {
            out.push(name);
            i += localNames.has(plain(three)) ? 2 : 1;
            continue;
        }
        if (word === 'co' && /^(louth|meath)$/.test(words[i+1])) out.push('county');
        else if (word === 'apt') out.push('apartment');
        else if (word === 'mt' && (!prev || house.test(prev)) && /^\p{L}/u.test(words[i+1]||'')) out.push('mount');
        else if (word === 'dr' && prev && /\p{L}/u.test(prev) && !house.test(prev) &&
            (!words[i+1] || /^(drogheda|duleek|laytown|bettystown|donacarney|mornington|co|county)$/.test(words[i+1]))) out.push('drive');
        // St Laurence St → Saint Laurence Street。只在路名有明确后缀时展开前缀。
        else if (word === 'st' && (!prev || house.test(prev)) &&
            /^(?:st|street|rd|road|ave?|avenue|park|lane|square|terrace|court|place|drive|close|view|green)$/.test(words[i+2])) {
            out.push('saint');
        } else if (prev && /\p{L}/u.test(prev) && !house.test(prev)) out.push(suffixes.get(word) ?? word);
        else out.push(word);
    }
    return out.join(' ');
}

function record(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function postal(value: string) {
    const compact = value.trim().toUpperCase().replace(/\s+/g, '');
    return /^(?:[ACDEFHKNPRTVWXY]\d{2}|D6W)[ACDEFHKNPRTVWXY0-9]{4}$/.test(compact) ? compact : '';
}

// R9.5 comparison only. Keep the original text, postcode and signed key.
// Only the terminal administrative suffix is optional, never a road or flat.
export function withoutCountry(line: string): string {
    return /\b(?:unit|apartment|flat|suite|room|block|floor|building|house|lodge|cottage|door) (?:ie|irl|ireland|éire|eire)$/.test(line)
        ? line : line.replace(/ (?:republic of ireland|ireland|éire|eire|irl|ie)$/, '');
}
export function countyCore(address: string): string {
    const line = withoutCountry(normalizeAddress(address.replace(/\bco\.(?=meath\b|louth\b)/ig,'Co ')
        .replace(/\.(?=[\s,]|$)/g,'')));
    const core = line.replace(/ (?:county )?(?:meath|louth)$/, '');
    if (core === line || !/\p{L}{2}/u.test(core) ||
        /\b(?:unit|apartment|flat|suite|room|block|floor|building|house|lodge|cottage|door|county|co|lh|mh|louth|meath)$/.test(core) ||
        /\b(?:county|co) \p{L}+$/u.test(core)) return line;
    return core;
}
export const localCountyName = (s?:string) => !s || s==='louth' || s==='meath';
export function compatibleCounty(a?:string,b?:string) {
    return a===b || (localCountyName(a) && localCountyName(b));
}

// 只接受一个完整、无冲突的结构化结果。不得用 formatted_address 的片段猜测缺失字段。
export function googleMatch(line: string, code: string, payload: unknown): {town: string} | null {
    if (typeof line !== 'string' || typeof code !== 'string' || !record(payload) ||
        payload.status !== 'OK' || !Array.isArray(payload.results) || payload.results.length !== 1) return null;
    const hit: unknown = payload.results[0];
    if (!record(hit) || (hit.partial_match !== undefined && hit.partial_match !== false) ||
        !Array.isArray(hit.address_components)) return null;

    const fields = new Map<string, string>();
    for (const part of hit.address_components as unknown[]) {
        if (!record(part) || !Array.isArray(part.types) || !part.types.length) return null;
        const name = typeof part.long_name === 'string' ? part.long_name.trim() : '';
        const short = typeof part.short_name === 'string' ? part.short_name.trim() : '';
        if (!name && !short) return null;
        for (const type of part.types) {
            if (typeof type !== 'string') return null;
            if (type === 'political') continue;
            if (fields.has(type) || /^(?:floor|room|post_box|postal_code_suffix)$/.test(type)) return null;
            if (type === 'country' && (short !== 'IE' || (name && !/^(?:ie|ireland|éire|eire)$/i.test(name)))) return null;
            if (type === 'postal_code' && name && short && postal(name) !== postal(short)) return null;
            if (type === 'street_number' && name && short && normalizeAddress(name) !== normalizeAddress(short)) return null;
            fields.set(type, name || short);
        }
    }
    const get = (type: string) => fields.get(type) ?? '';
    const eircode = postal(code);
    if (!get('country') || !eircode || postal(get('postal_code')) !== eircode) return null;
    if (typeof hit.formatted_address === 'string') {
        // 展示文本只能否决冲突的邮编，不能用来替代缺失的结构化字段。
        const codes = hit.formatted_address.match(/\b(?:[acdefhknprtvwxy]\d{2}|d6w) ?[acdefhknprtvwxy0-9]{4}\b/gi);
        if (codes?.some(item => postal(item) !== eircode)) return null;
    }
    const number = normalizeAddress(get('street_number'));
    const route = normalizeAddress(get('route'));
    const locality = get('locality'), postTown = get('postal_town');
    const town = locality || postTown;
    if (!house.test(number) || !/\p{L}/u.test(route) || !/\p{L}/u.test(town) ||
        (locality && postTown && normalizeAddress(locality) !== normalizeAddress(postTown))) return null;

    // Keep building, unit, road, district and town. Check the full Eircode independently.
    const normal = withoutCountry(normalizeAddress(line));
    const entered = normal.replace(/ ([a-z]\d(?:\d|w) ?[a-z0-9]{4})$/, (all, tail: string) =>
        postal(tail) === eircode ? '' : all);
    const unit = get('subpremise'), building = get('premise');
    const place = normalizeAddress(town);
    const street = number + ' ' + route;
    const base = [unit, building, street].filter(Boolean).join(' ');
    const district = get('sublocality_level_1') || get('sublocality') || get('neighborhood');
    const destinations = [normalizeAddress(base) + ' ' + place];
    if (district) destinations.push(normalizeAddress(base) + ' ' + normalizeAddress(district) + ' ' + place);

    const counties = new Set([get('administrative_area_level_1'), get('administrative_area_level_2')]
        .map(normalizeAddress).filter(s => /^(?:county |co |louth$|meath$)/.test(s))
        .map(s => s.replace(/^(?:county|co) /, '')));
    if (counties.size > 1 && !Array.from(counties).every(localCountyName)) return null;
    const county = Array.from(counties)[0];
    const compare = localCountyName(county) ? countyCore(entered) : entered;
    if (!destinations.some(dest => entered === dest ||
        compare === dest ||
        (county && (entered === dest + ' county ' + county || entered === dest + ' ' + county)))) return null;
    return {town: place === 'drogheda' ? 'Drogheda' : town};
}
