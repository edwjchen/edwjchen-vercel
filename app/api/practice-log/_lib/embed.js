// Shared by the practice-log API routes: read public info from Instagram's embed page.
export function decode(s) {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim()
}

// Best effort: read the caption, handle and cover frame from Instagram's public embed page.
export async function readEmbed(kind, code, { withImage = true } = {}) {
  const out = { caption: '', creator: '', image: null }
  try {
    const res = await fetch(`https://www.instagram.com/${kind === 'p' ? 'p' : 'reel'}/${code}/embed/captioned/`, {
      headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', 'accept-language': 'en' },
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) return out
    const html = await res.text()
    const cap = html.match(/<div class="Caption"[^>]*>([\s\S]*?)<div class="CaptionComments"/) || html.match(/<div class="Caption"[^>]*>([\s\S]*?)<\/div>/)
    if (cap) out.caption = decode(cap[1]).slice(0, 4000)
    const user = html.match(/class="UsernameText"[^>]*>([^<]+)</)
    if (user) out.creator = decode(user[1])
    const img = html.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/) || html.match(/<img[^>]+class="EmbeddedMediaImage"[^>]*>/)
    const src = img && (img[1] || (img[0].match(/src="([^"]+)"/) || [])[1])
    if (src && withImage) {
      const ir = await fetch(decode(src), { signal: AbortSignal.timeout(7000) })
      const type = ir.headers.get('content-type') || ''
      if (ir.ok && /^image\/(jpeg|png|webp|gif)/.test(type)) {
        const buf = Buffer.from(await ir.arrayBuffer())
        if (buf.length < 4_500_000) out.image = { media_type: type.split(';')[0], data: buf.toString('base64') }
      }
    }
  } catch (_) { /* Instagram unreachable or changed: fall back to the user's text */ }
  return out
}
