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

// Compare both variant sets for membership review only. The side omitting
// its county can match one explicit county. Two named counties never overlap.
// If there is more than one candidate, do not choose a destination by order.
export function sharedVariants(address: string, code: string): string[] {
    const key = sharedKey(address, code);
    if (!key) return [];
    if (localCounty.test(key) || key.includes(' county ')) return [key];
    return [key, key + ' county louth', key + ' county meath'];
}
