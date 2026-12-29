// Compare in memory. A postcode pin authorises a second query, never a delivery.
import { googleMatch, normalizeAddress as norm, compatibleCounty, localCountyName, countyCore, withoutCountry } from '../components/frontend/addressIdentity';

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown) => typeof x === 'string' ? x.trim() : '';
const postal = (x: unknown) => text(x).toUpperCase().replace(/\s/g, '');
const list = (x: unknown): unknown[] => obj(x) && x.status === 'OK' && Array.isArray(x.results) ? x.results : [];

function parse(hit: unknown, code: string) {
    if (!obj(hit) || !Array.isArray(hit.address_components) ||
        (hit.partial_match !== undefined && hit.partial_match !== false)) return null;
    const pc = postal(code);
    if (!/^(?:[ACDEFHKNPRTVWXY]\d\d|D6W)[ACDEFHKNPRTVWXY0-9]{4}$/.test(pc)) return null;
    const fields = new Map<string,string>();
    for (const part of hit.address_components) {
        if (!obj(part) || !Array.isArray(part.types) || !part.types.length) return null;
        const a = text(part.long_name), b = text(part.short_name), value = a || b;
        if (!value) return null;
        for (const k of part.types) {
            if (k === 'political') continue;
            if (typeof k !== 'string' || fields.has(k) || /^(floor|room|post_box|postal_code_suffix)$/.test(k)) return null;
            if (k === 'country' && (b !== 'IE' || !/^(ie|ireland|éire|eire)$/i.test(value))) return null;
            if (k === 'postal_code' && (postal(value) !== pc || (b && postal(b) !== pc))) return null;
            if (/^(street_number|subpremise|premise|route)$/.test(k) && a && b && norm(a) !== norm(b)) {
                // Expand a prefix only if this very route's long form confirms Saint.
                if (k!=='route' || !/^saint /.test(norm(a)) || norm(a)!==norm(b).replace(/^st /,'saint ')) return null;
            }
            fields.set(k, value);
        }
    }
    const get = (k: string) => norm(fields.get(k) || '');
    if (!get('country') || !get('postal_code')) return null;
    const codes = text(hit.formatted_address).match(/\b(?:[a-z]\d\d|D6W)\s?[a-z0-9]{4}\b/gi);
    if (codes?.some(c => postal(c) !== pc)) return null;
    const town = get('locality') || get('postal_town');
    if (get('postal_town') && get('postal_town') !== town) return null;
    const counties = new Set([get('administrative_area_level_1'), get('administrative_area_level_2')]
        .filter(c => /^(county |co |louth$|meath$)/.test(c)).map(c => c.replace(/^(county |co )/, '')));
    if ((counties.size > 1 && !Array.from(counties).every(localCountyName)) ||
        !obj(hit.geometry) || !obj(hit.geometry.location)) return null;
    const {lat,lng} = hit.geometry.location;
    if (typeof lat !== 'number' || typeof lng !== 'number' ||
        !(lat >= 51 && lat <= 56 && lng >= -11 && lng <= -5)) return null;
    const accuracy = text(hit.geometry.location_type);
    const district = get('sublocality_level_1') || get('sublocality') || get('neighborhood');
    return {get, town, district, county:[...counties][0], accuracy, lat, lng};
}

function origin(payload: unknown, code: string) {
    const rows = list(payload);
    const f = rows.length === 1 && parse(rows[0], code);
    return f && /^(ROOFTOP|APPROXIMATE|GEOMETRIC_CENTER)$/.test(f.accuracy) ? f : null;
}

export function reversePoint(payload: unknown, code: string): string | null {
    const f = origin(payload, code);
    return f ? f.lat + ',' + f.lng : null;
}

// Neighbours are not evidence about the requested Eircode. Inconsistent
// evidence, ambiguous units and competing same-code doors still fail closed.
function scope(hit: Record<string,unknown>, code: string): 'other'|'check'|'unsafe' {
    if (!Array.isArray(hit.address_components)) return 'unsafe';
    const parts = hit.address_components;
    if (parts.some(p => !obj(p) || !Array.isArray(p.types))) return 'unsafe';
    const fields = (t: string) => parts.filter(p => p.types.includes(t));
    const pcs = fields('postal_code');
    const printed = (text(hit.formatted_address).match(/\b(?:[a-z]\d\d|D6W)\s?[a-z0-9]{4}\b/gi) || []).map(postal);
    if (!pcs.length) {
        if (printed.includes(postal(code)) || fields('subpremise').length || fields('room').length || fields('floor').length) return 'unsafe';
        if (obj(hit.geometry) && hit.geometry.location_type === 'ROOFTOP' &&
            (fields('premise').length || fields('street_number').length)) return 'unsafe';
        return 'other';
    }
    if (pcs.length !== 1) return 'unsafe';
    const pc=postal(pcs[0].long_name || pcs[0].short_name);
    if (!/^(?:[ACDEFHKNPRTVWXY]\d\d|D6W)[ACDEFHKNPRTVWXY0-9]{4}$/.test(pc) ||
        (pcs[0].short_name && postal(pcs[0].short_name)!==pc) || printed.some(c=>c!==pc)) return 'unsafe';
    return pc===postal(code) ? 'check' : 'other';
}

// An estate or connecting road in the printed label can corroborate an extra
// component. The structured door, route and post town remain required.
function localStreet(line:string,code:string,hit:Record<string,unknown>,r:NonNullable<ReturnType<typeof parse>>) {
    const number=r.get('street_number'), route=r.get('route');
    if (!/^\d+[a-z]?$/.test(number) || !route || !localCountyName(r.county) ||
        r.get('premise') || r.get('subpremise') || /\b(?:unit|apt|flat|apartment|room|suite|floor|block|annex|annexe|basement|rear)\b/.test(line)) return null;
    const base=number+' '+route;
    const town=r.town==='tullyallen village'?'tullyallen':r.town;
    let input=countyCore(line);
    if(input.endsWith(' donore drogheda') && town==='donore')input=input.slice(0,-' drogheda'.length);
    if(!input.startsWith(base+' ') || !input.endsWith(' '+town))return null;
    const middle=input.slice(base.length,-town.length).trim();
    if(input!==[base,middle,town].filter(Boolean).join(' '))return null;
    if(middle) {
        const printed=text(hit.formatted_address).split(',').map(norm);
        if (!/^[\p{L} '’-]+$/u.test(middle) || printed[0]!==base || printed[1]!==middle ||
            !printed.slice(2).includes(r.town))return null;
    }
    const simple=base+' '+r.town;
    if(!googleMatch(simple,code,{status:'OK',results:[hit]}))return null;
    return {town:town==='drogheda'?'Drogheda':town};
}

export function reverseMatch(address: string, code: string, forward: unknown, reverse: unknown): {town:string} | null {
    const f = origin(forward, code);
    if (!f || !text(address)) return null;
    const line = withoutCountry(norm(address))
        .replace(/ ((?:[a-z]\d\d|d6w) ?[a-z0-9]{4})$/, (all,c) => postal(c) === postal(code) ? '' : all);
    // Administrative areas, route-only hits and postal centroids do not identify a building.
    let result: {town:string} | null = null;
    for (const hit of list(reverse)) {
        if (!obj(hit) || !Array.isArray(hit.types)) return null;
        const kind=scope(hit,code);
        if(kind==='unsafe')return null;
        if(kind==='other')continue;
        if (!hit.types.some(t => ['street_address','premise','subpremise'].includes(t))) {
            // A POI can also carry a competing door. Never discard such a row as area metadata.
            if (!Array.isArray(hit.address_components) || hit.address_components.some(p =>
                !obj(p) || !Array.isArray(p.types) || p.types.some(k => ['street_number','premise','subpremise'].includes(k))
            )) return null;
            continue;
        }
        const r = parse(hit, code);
        if (!r || r.accuracy !== 'ROOFTOP' || !/\p{L}/u.test(r.town) || result) return null;
        // A remote pin contradicts the forward result even if the labels match.
        if (Math.hypot((f.lat-r.lat)*111320, (f.lng-r.lng)*111320*Math.cos(f.lat*Math.PI/180)) > 100) return null;
        if ((f.town && f.town !== r.town) || (f.county && !compatibleCounty(f.county,r.county)) ||
            (f.district && f.district !== r.district)) return null;
        for (const k of ['street_number','route','subpremise','premise']) {
            if (f.get(k) && f.get(k) !== r.get(k)) return null;
        }
        const unit = r.get('subpremise'), building = r.get('premise');
        if ((hit.types.includes('subpremise') || /\b(apartment|unit|flat|suite|floor|room)\b/.test(line)) && !unit) return null;
        if (r.get('street_number')) {
            result = googleMatch(address,code,{status:'OK',results:[hit]}) ?? localStreet(line,code,hit,r);
            if (!result) return null;
        } else {
            // A named home must be explicitly identified as the premise, not guessed from a route or town.
            if (!hit.types.includes('premise') || !/\p{L}/u.test(building) || /\d/.test(building) ||
                [r.town,r.district,r.get('route')].includes(building)) return null;
            const base = [unit,building,r.get('route')].filter(Boolean).join(' ');
            const valid = ['',r.district].some(d => {
                const expected = [base,d,r.town].filter(Boolean).join(' ');
                return line === expected || (localCountyName(r.county) && countyCore(line) === expected) ||
                    (r.county && [expected+' county '+r.county,expected+' '+r.county].includes(line));
            });
            if (!valid) return null;
            result = {town:r.town === 'drogheda' ? 'Drogheda' : r.town};
        }
    }
    return result;
}
