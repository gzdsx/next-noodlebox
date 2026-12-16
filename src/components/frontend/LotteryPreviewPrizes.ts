// 维护奖品预览图的本地索引，实际奖池和奖品信息仍由接口提供。
// Only exact, verified public image URLs map to responsive local copies.
// The API owns the prize names, ordering, availability and all new images.
// 按原图地址映射缩略图，便于复用已压缩的素材。
const thumbnails: Record<string, string> = {
    'https://www.noodlebox.ie/storage/image/2026/12/7UVekIbYk57HqK2jqHxQ8BnLt8IZKgmj265FNggp.webp': 'prize-01',
    'https://www.noodlebox.ie/storage/image/2026/12/x5BHUcpqAfKBO7s6mVYTRFUtcsuUcRTTNiJ9HxsB.webp': 'prize-02',
    'https://www.noodlebox.ie/storage/image/2026/12/fKwbhmKdM3q5mkrWcMF7OpjYuHibJJrcJSxCOxdc.webp': 'prize-03',
    'https://www.noodlebox.ie/storage/image/2026/12/LRegqnzt3Np7hsBRLystwZVloH4ygUeLmQBvm9db.webp': 'prize-05',
    'https://www.noodlebox.ie/storage/image/2026/12/Q5nQrfPwhc8Ko9bJVBLIOSQ5gp7uJlY23N4D7553.webp': 'prize-04',
    'https://www.noodlebox.ie/storage/image/2026/12/7XGBsBT5V4IjQIJHPh44zQBnGH6slibcgepwnXrj.webp': 'prize-06',
    'https://www.noodlebox.ie/storage/image/2026/12/CpZ4S7Vxhjqxhmh0oqXwMp7To9zNCrpiovm0yitj.webp': 'prize-08',
    'https://www.noodlebox.ie/storage/image/2026/12/iK17hP8fEQyCIJIbA5HiLoyq552Ss1ogaZNRcYFk.webp': 'prize-07',
    'https://www.noodlebox.ie/storage/image/2026/12/MlG05aDxaBzUHTfrjIoNP1I40xHAPgW6gzw6Ei9K.webp': 'prize-09',
    'https://www.noodlebox.ie/storage/image/2026/12/lEYLTfkG51Z3XGuSEasRkRbl50HqbinkfaKSFmsG.webp': 'prize-11',
    'https://www.noodlebox.ie/storage/image/2026/12/IXk3ZJYCDBqHIRRGVsUd19a6pm2t0IHlwzwrIXim.webp': 'prize-10',
    'https://www.noodlebox.ie/storage/image/2026/12/k1rtv9KDKmKQLqInE4CCJexKTB88vbZRNkmstJ07.webp': 'prize-12',
    'https://www.noodlebox.ie/storage/image/2026/12/onaHeyG9ll0Uq6pWpxqjBAjEx5nVEdViUg6Siw19.webp': 'nbimg-v3-27710670902681bc55ca',
    'https://www.noodlebox.ie/storage/image/2026/12/j9rZ5LoVRDTTTk2ccys6MExT8UWdnsP952A5R37x.webp': 'nbimg-v3-d2856a02c22399140651',
    'https://www.noodlebox.ie/storage/image/2026/12/THeQtWOma58jfaYhkJpa6m8w3fdKWq2JYgEoZpSj.webp': 'nbimg-v3-1af10ac2581a07f35c22',
    'https://www.noodlebox.ie/storage/image/2026/12/tQ6SJGFxd11fiLNUiSjpE2OX6TCAlnhdQIIlCW1f.webp': 'nbimg-v3-84116569813c7509adf5',
    'https://www.noodlebox.ie/storage/image/2024/07/lHev72ejXX0nsreTna4KQHJt09Kr8KiOi6hGewPF.png': 'points-coin',
};

// 找不到对应预览图时保留原图作为回退。
export function prizeThumbnail(url: string) {
    const key = thumbnails[url];
    if (!key) return;
    // 积分奖品使用相应规格的图案。
    const sizes = key === 'points-coin' ? [160, 384]
        : key.startsWith('nbimg-') ? [144, 360, 640] : [144, 320, 512];
    const image = (size: number) => '/nb/assets/' + key + '-' + size + '.webp';
    return {
        src: image(sizes[1]),
        srcSet: sizes.map(size => image(size) + ' ' + size + 'w').join(', '),
    };
}
