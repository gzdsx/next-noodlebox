// 绘制各个抽奖入口共用的宝箱图案，点击和开奖由外层处理。
'use client';
import {useId} from 'react';

// Original Noodle Box ticket art. Unique SVG identifiers support multiple mounted chests.
export function LotteryChestArt({className = ''}: {className?: string}) {
    // 每个图案实例使用独立的标识，避免同页多个渐变互相引用。
    const uid = 'nb-'+useId().replace(/[^a-zA-Z0-9_-]/g, '');
    return (
        <svg className={'nb-lotto-art ' + className} aria-hidden="true" focusable="false" viewBox="0 0 320 274">
            <defs>
              <linearGradient id={`${uid}-gold`} x1="0" x2=".28" y1="0" y2="1">
               <stop stopColor="#fffdd5"/><stop offset=".19" stopColor="#fff38c"/><stop offset=".47" stopColor="#ffc140"/><stop offset=".72" stopColor="#ff951f"/><stop offset=".94" stopColor="#ffe369"/><stop offset="1" stopColor="#ffab23"/>
              </linearGradient>
              <linearGradient id={`${uid}-edge`} x2=".96" y2=".18">
               <stop stopColor="#e97010"/><stop offset=".18" stopColor="#ffcd3f"/><stop offset=".4" stopColor="#fff9aa"/><stop offset=".68" stopColor="#ffb629"/><stop offset="1" stopColor="#dc5709"/>
              </linearGradient>
              <linearGradient id={`${uid}-ruby`} x1=".7" x2=".56" y2="1">
               <stop stopColor="#ffa65a"/><stop offset=".11" stopColor="#ff6341"/><stop offset=".33" stopColor="#ff3722"/><stop offset=".67" stopColor="#ce1016"/><stop offset="1" stopColor="#8f0713"/>
              </linearGradient>
              <linearGradient id={`${uid}-plank`} x1=".3" y1="0" x2=".17" y2="1">
               <stop stopColor="#97071a"/><stop offset=".16" stopColor="#ff502a"/><stop offset=".84" stopColor="#e11d1d"/><stop offset="1" stopColor="#a50717"/>
              </linearGradient>
              <radialGradient id={`${uid}-fire`}><stop stopColor="#fff"/><stop offset=".43" stopColor="#fff887"/><stop offset=".83" stopColor="#ffac1d"/><stop offset="1" stopColor="#e23700"/></radialGradient>
              <path id={`${uid}-star`} d="M0 -13 3.8 -4.5 13 -4 6 2 8 11 0 6.5 -8 11 -6 2 -13 -4 -3.8 -4.5Z"/>
              <path id={`${uid}-glint`} fill="#ffffdc" d="M0 -17Q1 -2 14 0Q1 2 0 17Q-1 2 -14 0Q-1 -2 0 -17Z"/>
              <g id={`${uid}-gem`}>
               <circle cy="3" r="32" fill="#c65904" stroke="#791b07" strokeWidth="2.3"/>
               <circle r="32" fill={`url(#${uid}-gold)`} stroke="#ffed76" strokeWidth="2"/>
               <circle r="25" fill="#e98308" stroke="#b94b02" strokeWidth="1.5"/><circle cy="2" r="23" fill={`url(#${uid}-edge)`}/>
               <use href={`#${uid}-star`} transform="translate(0 1.5) scale(1.47)" fill="#b94a06"/><use href={`#${uid}-star`} transform="translate(0 -1) scale(1.44)" fill="#fff689"/>
               <path d="M-25 -14Q-15 -32 6 -28" fill="none" stroke="#fffacc" strokeWidth="3.3" strokeLinecap="round"/>
              </g>
              <g id={`${uid}-base`} strokeLinejoin="round">
               <path d="M45 178 269 184 265 220 213 254 52 228Z" fill="#681019" stroke="#4b0d0a" strokeWidth="5"/>
               <path d="M38 129 222 149 214 245 48 220Z" fill={`url(#${uid}-plank)`} stroke="#610e0a" strokeWidth="5"/>
               <path d="M221 148 282 113 270 209 214 245Z" fill="#930c1b" stroke="#620815" strokeWidth="4"/>
               <path d="m222 161 51-30-3 19-50 30zm-3 25 50-30-3 18-48 31z" fill="#d41d1a"/>
               <path d="m43 165 175 22 58-35m-230 41 170 23 57-35" fill="none" stroke="#7b1111" strokeWidth="4"/>
               <path d="m44 169 173 22m-170 6 167 23" fill="none" stroke="#ff8d52" strokeWidth="2.5"/>
               <path d="m47 211 167 24 57-36-1 13-56 37-166-25Z" fill={`url(#${uid}-edge)`} stroke="#8c3006" strokeWidth="3"/>
               <path d="m54 140 23 3 6 84-22-3zm124 13 24 2-6 87-22-3z" fill={`url(#${uid}-gold)`} stroke="#a53706" strokeWidth="3.5"/>
               <path d="m220 152 14-9-9 96-12 8zm48-27 12-6-10 91-11 7z" fill={`url(#${uid}-edge)`} stroke="#9e3103" strokeWidth="3"/>
               <path d="M40 129 99 97 282 113 221 154Z" fill="#691009" stroke="#ffc742" strokeWidth="5"/>
               <path d="m49 130 54-23 169 8-53 34Z" fill={`url(#${uid}-fire)`}/>
               <path d="m39 130 182 21 62-37-1 15-61 36-180-22Z" fill={`url(#${uid}-gold)`} stroke="#992603" strokeWidth="3"/>
               <path d="m44 132 177 21 58-36" fill="none" stroke="#fff6a6" strokeWidth="4"/>
               <g fill="#803107" stroke="#fff586" strokeWidth="2.8">
                <circle cx="69" cy="158" r="3.5"/><circle cx="73" cy="212" r="3.5"/><circle cx="187" cy="228" r="3.5"/><circle cx="189" cy="173" r="3.5"/>
               </g>
              </g>
              <g id={`${uid}-top`} strokeLinejoin="round">
               <path d="M34 129Q24 78 79 56L94 53 239 64Q288 64 288 116L220 156 35 135Z" fill={`url(#${uid}-ruby)`} stroke="#6b1107" strokeWidth="6"/>
               <path d="M43 103Q49 70 92 59L231 71Q208 80 205 119Z" fill="#ff9772" opacity=".53"/>
               <path d="M41 117Q42 91 61 78L204 91Q189 109 197 134Z" fill="#f32318"/>
               <path d="M35 128Q29 68 87 54L106 56Q56 74 61 132ZM172 145Q164 84 219 64L244 66Q190 83 198 148Z" fill={`url(#${uid}-gold)`} stroke="#b34004" strokeWidth="3.4"/>
               <path d="M40 100Q55 60 90 57M178 108Q189 75 225 67M93 60 183 68" fill="none" stroke="#fff3a0" strokeWidth="4" strokeLinecap="round"/>
               <path d="M214 148C211 104 233 73 254 73Q283 73 285 114Z" fill="#960c14" stroke={`url(#${uid}-edge)`} strokeWidth="8"/>
               <path d="M228 129Q229 88 255 85Q271 85 275 106Z" fill={`url(#${uid}-ruby)`}/>
               <path d="m36 102 172 16m-172-5 174 17" stroke="#700d0c" strokeOpacity=".5" strokeWidth="3"/>
               <path d="m32 120 186 20 68-36 2 14-68 39-187-22Z" fill={`url(#${uid}-gold)`} stroke="#8a2c01" strokeWidth="3"/>
               <path d="m35 121 183 21 64-35" fill="none" stroke="#ffef93" strokeWidth="3.7"/>
              </g>
              <g id={`${uid}-lock`} transform="translate(128 153) rotate(7)" strokeLinejoin="round">
               <path d="M-28-18H28V6Q26 26 0 34Q-26 26-28 6Z" fill="#9d3702" stroke="#831d04" strokeWidth="5"/>
               <path d="M-28-21H28V2Q26 23 0 29Q-26 23-28 2Z" fill={`url(#${uid}-gold)`} stroke="#ffda57" strokeWidth="3"/>
               <path d="M-18-11H18V3Q18 14 0 20Q-18 15-18 3Z" fill="#ffb31e" stroke="#db5908" strokeWidth="2.8"/>
               <path d="M-4 2A8 8 0 1 1 4 2L7 12H-7Z" fill="#500f10"/>
               <path d="M-26-16V-20H18" stroke="#fffac4" strokeWidth="4" fill="none"/>
              </g>
             </defs>
              <g transform="rotate(-10 163 156)">
               <use href={`#${uid}-base`}/><g className="nb-lotto-lid"><use href={`#${uid}-top`}/></g>
               <g className="nb-lotto-lock"><use href={`#${uid}-lock`}/></g>
              </g>
              <g className="nb-lotto-float"><use href={`#${uid}-gem`} transform="translate(230 38) rotate(15) scale(.91)"/></g>
              <g className="nb-lotto-float nb-lotto-little"><use href={`#${uid}-gem`} transform="translate(46 82) rotate(-23) scale(.56)"/></g>
              <g className="nb-lotto-flash"><use href={`#${uid}-glint`} transform="translate(85 71) scale(1.47)"/><use href={`#${uid}-glint`} transform="translate(235 194) scale(1.15)"/><use href={`#${uid}-glint`} transform="translate(291 47) scale(.86)"/></g>
             
        </svg>
    );
}
