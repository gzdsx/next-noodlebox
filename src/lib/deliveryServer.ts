// Website only. Keep the customer's confirmed pair, never a provider response.
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile,rename,appendFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {formatCode,validCode,fromLookup,reconcileUnit,savedAddress} from '../components/frontend/deliveryAddress';
import {googleMatch,normalizeAddress} from '../components/frontend/addressIdentity';
import {sharedKey,sharedVariants,sameSpellingGroup} from '../components/frontend/sharedIdentity';
import {reversePoint,reverseMatch} from './deliveryGeocode';
import {execFile} from 'node:child_process';

const root = () => process.env.NB_DELIVERY_DIR || '/var/lib/nb-delivery';
const clean = (x:unknown,max:number): x is string =>
    typeof x==='string' && x.length<=max && !/[\u0000-\u001f\u007f]/.test(x);
export class CheckError extends Error {
    constructor(public status:number) { super('Address check unavailable'); }
}
function digest(...parts:string[]) {
    const secret=process.env.AUTH_SECRET;
    if (!secret) throw new CheckError(503);
    return createHmac('sha256',secret).update(JSON.stringify(['delivery-v1',...parts])).digest('base64url');
}
function equal(a:string,b:string) {
    return typeof a==='string' && /^[\w-]{43}$/.test(a) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
function metric(event:string) {
    const day=new Date().toISOString().slice(0,10);
    void appendFile(join(root(),day+'.events'),event+'\n',{mode:0o600}).catch(()=>{});
}
const requests=new Map<string,{until:number,count:number}>();
function limit(owner:string,external:boolean) {
    const key=digest('limit',owner,String(external)), now=Date.now();
    if (requests.size>2000) for (const [k,v] of requests) if (now>=v.until) requests.delete(k);
    const prev=requests.get(key);
    if (!prev || now>=prev.until) requests.set(key,{count:1,until:now+60000});
    else if (++prev.count>(external?18:180)) throw new CheckError(429);
}
type Meta={town:string;unit:boolean;publish?:boolean;trustedLocal?:boolean};
type Index={byCode:Map<string,Set<string>>,exact:Map<string,boolean>};
let catalog:Promise<Index>|undefined;
async function loadBook():Promise<Index> {
    const byCode=new Map<string,Set<string>>();
    const exact=new Map<string,boolean>();
    const rows=JSON.parse(await readFile(join(root(),'shared-v1.json'),'utf8'));
    if(!Array.isArray(rows)||!rows.length) throw new CheckError(503);
    for (const r of rows) {
        if(typeof r.verified!=='boolean'||typeof r.address!=='string'||typeof r.eircode!=='string') throw new CheckError(503);
        const key=sharedKey(r.address,r.eircode);
        const code=formatCode(r.eircode);
        if(validCode(code)){
            if(!byCode.has(code)) byCode.set(code,new Set());
            byCode.get(code)!.add(key||'');
        }
        if(!key) continue; // Unsafe pairs must never produce a receipt.
        exact.set(key,r.verified || !!exact.get(key));
    }
    if(!exact.size) throw new CheckError(503);
    return {exact,byCode};
}
async function shared(address:string,code:string) {
    const keys=sharedVariants(address,code);
    if(!keys.length) return;
    const {exact,byCode}=await (catalog??=loadBook().catch(()=>{
        catalog=undefined; metric('shared_index_error'); throw new CheckError(503);
    }));
    // sharedVariants expands only the local county, never town, road or unit.
    // A verified row outranks a pending alias, while old exact keys stay valid.
    const matches=keys.filter(k=>exact.has(k));
    const confirmed=matches.find(k=>exact.get(k));
    if(confirmed)return {key:confirmed,verified:true,aliases:matches};
    // Existing exact keys and signed receipts keep their original meaning.
    // Only fall back when every full address for this code agrees.
    const options=Array.from(byCode.get(formatCode(code))||[]).sort();
    if (sameSpellingGroup(keys[0], options)) {
        const key=options.find(k=>exact.get(k))||options[0];
        return {key,verified:exact.get(key),aliases:options};
    }
    if(matches.length)return {key:matches[0],verified:false,aliases:matches};
}
function sign(owner:string,address:string,code:string,info:Meta) {
    const data=Buffer.from(JSON.stringify(info)).toString('base64url');
    return data+'.'+digest('receipt',owner,address,code,data);
}
function row(owner:string,address:string,code:string,unit:boolean,identity:string) {
    // Additional unit information supplied by a customer stays with that account.
    const key=digest('r5-confirmation',unit?owner:'',code,unit?address:identity);
    return {key,file:join(root(),'confirmed-r5',key.slice(0,2),key)};
}
async function remember(owner:string,address:string,code:string,info:Meta) {
    const id=sharedKey(address,code);
    if(!id) return;
    const seed=await shared(address,code);
    if(seed?.verified && !info.unit) return;
    const {key,file}=row(owner,address,code,info.unit,seed?.key||id);
    await mkdir(dirname(file),{recursive:true,mode:0o700});
    const tmp=file+'.'+randomUUID();
    const publish=!!info.publish && !seed && !info.unit;
    const signature=digest('saved-r5',key,info.town,String(info.unit),String(publish));
    // trustedLocal describes this checkout only. Preserve the existing R5 file format.
    await writeFile(tmp,JSON.stringify({town:info.town,unit:info.unit,publish,signature}),{mode:0o600,flag:'wx'});
    await rename(tmp,file);
    metric(seed?'pending_verified':'new_verified');
}
// No account data, provider response, raw coordinates or credentials in the index.
async function retain(owner:string,address:string,code:string,info:Meta) {
    if(info.unit) return;
    try { await remember(owner,address,code,info); }
    catch { metric('index_write_error'); }
}
async function known(owner:string,address:string,code:string) {
    const identity=sharedKey(address,code);
    if (!identity) return;
    const seed=await shared(address,code);
    if(seed?.verified) {
        metric('shared_verified_hit');
        const trustedLocal=seed.key===identity;
        return {hit:true,town:'',trustedLocal,proof:sign(owner,address,code,{town:'',unit:false,trustedLocal})};
    }
    // Older alternate spellings may already have their own signed receipt.
    // Look up existing signatures under their original spelling. Receipt
    // verification still uses the original key, then binds the new proof
    // to the current account and its exact submitted text.
    const variants=new Set([seed?.key||identity,...sharedVariants(address,code),...(seed?.aliases||[])]);
    const attempts: [boolean,string][]=Array.from(variants,k=>[false,k]);
    attempts.push([true,identity]);
    for (const [unit,recordKey] of attempts) {
        const {key,file}=row(owner,address,code,unit,recordKey);
        try {
            const item=JSON.parse(await readFile(file,'utf8'));
            if (item.unit!==unit || !clean(item.town,120) ||
                !equal(item.signature,digest('saved-r5',key,item.town,String(unit),String(item.publish)))) continue;
            // Do not widen a spelling fallback, an account's extra unit or a
            // pre-R5 order receipt into a locality-only exception.
            const trustedLocal=!unit && recordKey===identity;
            const info={town:item.town,unit,publish:item.publish===true && recordKey===identity,trustedLocal};
            const addedUnit=unit?address.split(', ')[0]:undefined;
            metric('local_hit');
            return {hit:true,town:info.town,addedUnit,trustedLocal,proof:sign(owner,address,code,info)};
        } catch (e) {
            if ((e as NodeJS.ErrnoException).code!=='ENOENT') metric('index_read_error');
        }
    }
    // R4 deliberately removed questionable shared rows. Never import an old
    // order into the public book or override a current pending classification.
    if(seed) {metric('shared_pending');return {hit:false,pending:true};}
    for (const unit of [false,true]) {
        const key=digest('order',unit?owner:'',code,unit?address:normalizeAddress(address));
        try {
            const r=JSON.parse(await readFile(join(root(),'confirmed',key.slice(0,2),key),'utf8'));
            if(r.unit!==unit||!clean(r.town,120)||!equal(r.signature,digest('saved',key,r.town,String(unit)))) continue;
            metric('prior_verified_hit');
            return {hit:true,town:r.town,addedUnit:unit?address.split(', ')[0]:undefined,
                proof:sign(owner,address,code,{town:r.town,unit})};
        } catch(e) {
            if((e as NodeJS.ErrnoException).code!=='ENOENT') metric('index_read_error');
        }
    }
}

// Only confirmed website orders may introduce a new public search suggestion.
// The CLI command is fixed. No shell, no user-controlled arguments or inherited secrets.
async function publishOrder(address:string,code:string) {
    if (root()!=='/var/lib/nb-delivery') return;
    await new Promise<void>((resolve)=>{
        const child=execFile('/usr/bin/php',['/var/lib/nb-delivery/register-r5.php'],{
            cwd:'/vdata/wwwroot/noodlebox/www',env:{PATH:'/usr/bin:/bin',NODE_ENV:'production'},timeout:2300,maxBuffer:1024
        },(err,out)=>{metric(!err&&/^(added|present|conflict|restricted)$/.test(out.trim())?
            'book_'+out.trim():'book_publish_error');resolve();});
        child.stdin?.on('error',()=>{}).end(JSON.stringify({address,code}));
    });
}

// Verify the submitted pair on the server. No receipt enters Laravel.
export function acceptDeliveryOrder(owner:string,body:unknown,proof:string,verifiedTown?:(town:string,trustedLocal:boolean)=>void): null|(()=>Promise<void>) {
    if (!owner || !clean(proof,1024)) return null;
    const order=body as {shipping_method?:string;shipping?:{address?:unknown;eircode?:unknown}};
    const address=order?.shipping?.address,code=order?.shipping?.eircode;
    if (order?.shipping_method!=='flat_rate'||!clean(address,650)||!address.trim()||
        !clean(code,10)||!validCode(code)||formatCode(code)!==code) return null;
    const chunks=proof.split('.');
    if (chunks.length!==2 || !equal(chunks[1],digest('receipt',owner,address,code,chunks[0]))) return null;
    const info:Meta=JSON.parse(Buffer.from(chunks[0],'base64url').toString('utf8'));
    if (!clean(info?.town,120)) return null;
    verifiedTown?.(info.town,info.trustedLocal===true && info.unit===false);
    return async () => {
        try {
            await remember(owner,address,code,info);
            metric('order_confirmed');
            if (info.publish && !info.unit && sharedKey(address,code) && !await shared(address,code))
                await publishOrder(address,code);
        }
        catch { console.warn('Delivery index unavailable after order creation'); }
    };
}

const pending=new Map<string,Promise<any>>();
async function once(key:string,work:()=>Promise<any>) {
    const existing=pending.get(key);
    if (existing) { metric('duplicate_in_flight'); return existing; }
    const promise=work().finally(()=>pending.delete(key));
    pending.set(key,promise);
    return promise;
}
async function requestJson(url:URL,timeout:number) {
    const r=await fetch(url.toString(),{headers:{Accept:'application/json'},cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(timeout)});
    if (!r.ok) throw new CheckError(502);
    return r.json();
}
async function google(code:string,point?:string) {
    const key=process.env.NB_GEOCODING_KEY ||
        (await readFile(join(root(),'geocoding.key'),'utf8')).trim();
    if (!key) throw new CheckError(503);
    const url=new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.search=new URLSearchParams(point?{latlng:point,language:'en',key}:
        {address:code,components:'country:IE',language:'en',key}).toString();
    metric(point?'google_reverse_call':'google_call');
    return requestJson(url,4200);
}

async function lookup(owner:string,link:unknown,address:string,code:string) {
    if (!clean(link,8000)) throw new CheckError(400);
    let url:URL;
    try { url=new URL(link); } catch { throw new CheckError(400); }
    if (url.origin!=='https://api.autoaddress.com'||url.username||url.password||url.hash||
        !/^\/3\.0\/(?:autocomplete|drilldown|lookup)\/?$/i.test(url.pathname)||!url.search) throw new CheckError(400);
    limit(owner,true);
    const result=await once(digest('aa',owner,url.href),async()=>{
        metric(/\/lookup\/?$/i.test(url.pathname)?'aa_lookup_call':'aa_options_call');
        const res=await requestJson(url,7800);
        if (res?.type==='lookup' && res.address) metric('aa_lookup_returned');
        return res;
    });
    if (result?.type!=='lookup') {
        if (!Array.isArray(result?.options)) throw new CheckError(502);
        return {result};
    }
    const found=fromLookup(result.address);
    if (!found.eircode || (code && found.eircode!==code)) return {result};
    const selected=reconcileUnit(address,found);
    if (!clean(selected.address,650)||!clean(selected.town??'',120)) throw new CheckError(422);
    const info={town:selected.town||'',unit:!!selected.addedUnit,publish:!selected.addedUnit};
    // Remember the verified destination only. An incorrect typed door is never promoted.
    await retain(owner,found.address,found.eircode,{town:info.town,unit:false,publish:true});
    return {result,proof:sign(owner,selected.address,found.eircode,info)};
}

export async function handleDelivery(owner:string,body:unknown) {
    if (!owner) throw new CheckError(401);
    const {action,address,code:raw,link}=(body||{}) as Record<string,unknown>;
    if (!clean(address,650)||!clean(raw,18)) throw new CheckError(400);
    const code=formatCode(raw);
    if (action==='lookup') {
        if (code && !validCode(code)) throw new CheckError(400);
        return lookup(owner,link,address,code);
    }
    if ((action!=='local' && action!=='verify')||!validCode(code)) throw new CheckError(400);
    const parsed=savedAddress(address,code);
    if (parsed.savedCodes?.length || parsed.address!==address) throw new CheckError(422);
    limit(owner,false);
    const local=await known(owner,address,code);
    if (local) return local;
    if (action==='local') { metric('local_miss'); return {hit:false}; }
    // A code without a street requires an explicit full-address selection.
    if (!address.trim()) return {hit:false};
    limit(owner,true);
    let answer;
    try { answer=await once(digest('geo',code),()=>google(code)); }
    catch { metric('google_unavailable'); return {hit:false}; }
    let match=googleMatch(address,code,answer);
    const point=!match && reversePoint(answer,code);
    if(point) {
        try {
            const reverse=await once(digest('reverse',code,point),()=>google(code,point));
            match=reverseMatch(address,code,answer,reverse);
            if(match) metric('google_reverse_match');
        } catch {metric('google_reverse_unavailable');}
    }
    if (!match) {
        metric(['OK','ZERO_RESULTS'].includes(answer?.status)?'google_incomplete':'google_unavailable');
        return {hit:false};
    }
    // Retain only a town actually present in the customer's own text.
    const words=address.split(/[\s,]+/);
    const area=normalizeAddress(match.town);
    const span=area.split(' ').length;
    const start=words.findIndex((_,i)=>normalizeAddress(words.slice(i,i+span).join(' '))===area);
    if (start<0) return {hit:false};
    const supplied=words.slice(start,start+span).join(' ');
    metric('google_match');
    const info={town:supplied,unit:false,publish:true};
    await retain(owner,address,code,info);
    return {hit:true,town:supplied,proof:sign(owner,address,code,info)};
}
