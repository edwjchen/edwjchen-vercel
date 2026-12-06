// Practice log: free caption lookup (no AI). Returns the public caption and handle of a reel
// so the app can tag it by keyword matching.
import { readEmbed } from '../_lib/embed'

export const runtime = 'nodejs'

export async function GET(request) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code') || ''
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(code)) return Response.json({ error: 'Bad reel id.' }, { status: 400 })
  const kind = searchParams.get('kind') === 'p' ? 'p' : 'reel'
  const embed = await readEmbed(kind, code, { withImage: false })
  return Response.json({ caption: embed.caption, creator: embed.creator }, { headers: { 'cache-control': 'public, s-maxage=86400' } })
}
