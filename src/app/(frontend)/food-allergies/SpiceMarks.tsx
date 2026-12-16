// 辣度图例按轻、中、重依次展示，每一档都保留对应的本地备用图片。
'use client';
import s from '@/components/frontend/StoryPages.module.css';

// 每组第一项为原站图片，第二项供加载失败时回退。
const marks = [
    ['https://noodlebox.ie/storage/image/2024/03/Q87f3f0EVaMt8PeLQBLtuzPKMWHJO8uznTir7KnG.png','/spicy-slightly.png'],
    ['https://noodlebox.ie/storage/image/2024/03/KJqTGS4O6XDrEFjifIlMYbawal5owdA0hdfLCsdT.png','/spicy-medium.png'],
    ['https://noodlebox.ie/storage/image/2024/03/5wZCq0oF5EB57p2Ivq1CvCNtxmD53SnlW8VR33Pv.png','/spicy-super.png'],
] as const;

// 切换备用图前先检查当前地址，防止备用图也失败时反复请求。
export default function SpiceMarks() {
    return <div className={s.heat}>
        {marks.map(([src,local],i) =>
            <img key={src} src={src} width="48" height="48" alt={'Spice level '+(i+1)} loading="lazy"
                 onError={event => {
                     if (event.currentTarget.getAttribute('src') !== local) event.currentTarget.src = local;
                 }}/>
        )}
    </div>;
}
