/** SRS-8 FR-8.6: images the chat may load: `data:` and `blob:` only. */
export const isLocalImageSrc = (src) => typeof src === 'string' && /^(data|blob):/i.test(src.trim())
