import {normalizeAddress} from './addressIdentity';
import {formatCode, savedAddress, validCode} from './deliveryAddress';

const localCounty = / (?:county )?(louth|meath)$/;
const country = / (?:republic of ireland|ireland|éire|eire|irl|ie)$/;

// Compare the entire delivery destination. Do not remove door, flat, estate,
// route or locality tokens, even when two records have the same Eircode.
export function sharedKey(address: string, code: string): string {
    if (typeof address !== 'string' || typeof code !== 'string' ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(address + code)) return '';
    const pair = savedAddress(address, code);
    if (pair.savedCodes?.length || !validCode(pair.eircode)) return '';
    const body = sharedStreetText(pair.address);
    return body ? formatCode(pair.eircode) + '|' + body : '';
}

// Text-only identity supports review of records without a code, never checkout.
export function sharedStreetText(address: string): string {
    if (typeof address !== 'string' || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(address)) return '';
    // A terminal full stop and repeated spaces are display differences.
    // Keep hyphens, slashes, initials and interior punctuation in identifiers.
    const normalized = normalizeAddress(address.replace(/\b(co|st|apt|rd|ave)\.(?=\p{L})/giu, '$1 ')
        .replace(/\.(?=[\s,]|$)/g, ''));
    const line = /\b(?:unit|apt|apartment|flat|suite|room|block|floor) (?:ie|irl)$/.test(normalized)
        ? normalized : normalized.replace(country, '');
    if (/^(?:(?:county )?(?:meath|louth)|ireland|éire|eire|irl|ie)$/.test(line)) return '';
    const county = line.match(localCounty);
    const base = county ? line.slice(0, county.index) : line;
    if (!/\p{L}{2}/u.test(base)) return '';
    if (county && (/(?:^| )county (?:louth|meath)(?: |$)/.test(base) ||
        /(?:^| )(?:louth|meath)$/.test(base))) return '';
    return base + (county ? ' county ' + county[1] : '');
}

// Preserve the legacy first key for signed receipts. The only other keys
// are the identical code and complete destination with a local county suffix.
export function sharedVariants(address: string, code: string): string[] {
    const key = sharedKey(address, code);
    if (!key) return [];
    const core=key.replace(localCounty,'');
    if (core.includes(' county ') || /\b(?:unit|apt|apartment|flat|suite|room|block|floor|building|house|lodge|cottage|door|co|lh|mh|louth|meath)$/.test(core)) return [key];
    return [...new Set([key,core,core+' county louth',core+' county meath'])];
}

// R7 compares *existing* R5 keys. Never use a relaxed spelling as a receipt
// key or as a fee, overwrite, or deletion instruction.
const localJoins = new Map([
    ['grange rath','grangerath'], ['knights wood','knightswood'],
    ['castle manor','castlemanor'], ['rath view','rathview'],
    ['cross lane','crosslane'], ['boyne lodge','boynelodge'],
    ['green park','greenpark'], ['meadow view','meadowview'],
    ['fire station','firestation'], ['money more','moneymore'],
    ['termon abbey','termonabbey'], ['scarl et','scarlet'],
    ['moore court','moorecourt'], ['mc ardle','mcardle'],
    ['knock brack','knockbrack'], ['castle glen','castleglen'],
]);
const estateNames = new Set(localJoins.values());
const numbered = /^([0-9]+[a-z]?(?:[-/][0-9]+[a-z]?)*) (.+)$/;
const protectedDetail = /\b(?:apt|apartment|unit|building|flat|suite|floor|block|room|basement|annex|annexe|lot|door|number|no|county|co|lh|mh|louth|meath)\b/;
const locality = /^(?:drogheda|slane|donore|laytown|bettystown|duleek|dunleer|mornington|donacarney|baltray|tullyallen|clogherhead|julianstown|termonfeckin|stamullen|collon|oldbridge|bellewstown|monasterboice|tinure|mell|ardee|sandpit|gormanston|balbriggan|riverbank|martello)$/;

function spellingParts(key: string) {
    const split = key.indexOf('|');
    if (split < 1 || key.length > 700) return;
    const code = key.slice(0,split);
    if (!validCode(code)) return;
    const text = key.slice(split+1).replace(/ (?:co |county )?(lh|mh)$/,
        (_, short) => short === 'lh' ? ' county louth' : ' county meath');
    const m = numbered.exec(text.replace(/ county (louth|meath)$/, ''));
    // Keep houses without a number, units and any further identifiers on
    // the original strict path. Never join arbitrary words or numeric fields.
    if (!m || !/^[a-záéíóú' -]+$/.test(m[2]) || protectedDetail.test(m[2]) ||
        /\b(?:house|lodge|cottage)$/.test(m[2])) return;
    const words = m[2].normalize('NFD').replace(/\u0301/g,'')
        .replace(/([a-z])'{1,2}(?=[a-z])/g,'$1').split(' ');
    const result: string[] = [];
    for (let i=0; i<words.length; i++) {
        const word = words[i], next = words[i+1];
        const alias = localJoins.get(word+' '+next);
        if (alias) { result.push(alias); i++; continue; }
        const followedByPlace = !next || locality.test(next) || estateNames.has(next) ||
            localJoins.has(next+' '+words[i+2]);
        if (i>0 && (word==='cl'||word==='dr') && followedByPlace) {
            result.push(word==='cl'?'close':'drive');
        } else if (i===0 && word==='st' && /^(?:drive|dr|close|cl|street|road|park|lane|avenue)$/.test(words[2])) {
            result.push('saint');
        } else result.push(word);
    }
    return {code, door:m[1], street:result.join(' ')};
}

// R9.5 permits only local administrative differences. All addresses in
// this spelling fallback must still identify the same door and street.
export function sameSpellingGroup(source:string, candidates:readonly string[]): boolean {
    if (!candidates.length) return false;
    const ref=spellingParts(source);
    if (!ref) return false;
    for (const key of candidates) {
        const item=spellingParts(key);
        if (!item || item.code!==ref.code || item.door!==ref.door || item.street!==ref.street) return false;
    }
    return true;
}
