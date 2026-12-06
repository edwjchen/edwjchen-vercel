// Practice log: optional Claude backup for tagging a reel when keyword matching finds nothing.
// Uses Claude Haiku 5.5 (the cheapest model) at low effort to keep cost to a fraction of a cent.
// Needs two Vercel env vars: ANTHROPIC_API_KEY and PRACTICE_LOG_TOKEN (a passphrase
// the app sends so strangers can't spend your credit).
import Anthropic from '@anthropic-ai/sdk'
import { readEmbed } from '../_lib/embed'

export const runtime = 'nodejs'
export const maxDuration = 60

const CATEGORIES = ['Toprock', 'Godown', 'Footwork', 'Freeze', 'Power', 'Transition', 'Concept/Drill']

const SCHEMA = {
  type: 'object',
  properties: {
    is_tutorial: { type: 'boolean', description: 'True if the reel teaches or breaks down a breaking move or drill.' },
    title: { type: 'string', description: 'Short name of the main move, as b-boys/b-girls call it, e.g. "6-step", "Baby freeze", "Windmill".' },
    category: { type: 'string', enum: CATEGORIES },
    difficulty: { type: 'integer', enum: [1, 2, 3, 4, 5], description: '1 = first-month basics, 5 = advanced power/blowups.' },
    tags: { type: 'array', items: { type: 'string' }, description: '2-6 lowercase tags: move names, aliases, body parts, drill types.' },
    notes: { type: 'string', description: 'One or two lines of practice cues taken from the caption. Empty if none.' },
    creator: { type: 'string', description: 'Instagram handle without @, or empty.' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
  required: ['is_tutorial', 'title', 'category', 'difficulty', 'tags', 'notes', 'creator', 'confidence'],
  additionalProperties: false,
}

const SYSTEM = `You tag breaking (breakdance) tutorial reels for a dancer's personal practice log.
You get what is public about one Instagram reel: its caption, the creator handle, and sometimes a cover frame.
Name the main move the reel teaches using common breaking terminology, pick one category, rate difficulty 1-5, and give a few useful tags.
Category guide: Toprock = upright dancing; Godown = transitions from standing to floor; Footwork = floor steps like 6-step, CCs, sweeps; Freeze = held positions like baby/chair/air freeze; Power = continuous rotations like windmill, flare, swipe, headspin; Transition = linking moves; Concept/Drill = musicality, conditioning, practice methods.
If the caption is missing or vague, lean on the user's own title and notes, guess sensibly, and set confidence to low.`

export async function POST(request) {
  const token = process.env.PRACTICE_LOG_TOKEN
  if (!process.env.ANTHROPIC_API_KEY || !token) {
    return Response.json({ error: 'AI tagging is not set up on the server yet.' }, { status: 503 })
  }
  if (request.headers.get('x-plog-token') !== token) {
    return Response.json({ error: 'Wrong passphrase.' }, { status: 401 })
  }
  let body
  try { body = await request.json() } catch { return Response.json({ error: 'Bad request.' }, { status: 400 }) }
  const code = String(body.code || '')
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(code)) return Response.json({ error: 'Bad reel id.' }, { status: 400 })
  const kind = body.kind === 'p' ? 'p' : 'reel'
  const userTitle = String(body.title || '').slice(0, 200)
  const userNotes = String(body.notes || '').slice(0, 1000)

  const embed = await readEmbed(kind, code)
  const text = [
    `Caption: ${embed.caption || '(not available)'}`,
    `Creator: ${embed.creator || String(body.creator || '') || '(unknown)'}`,
    userTitle && `The dancer's own title: ${userTitle}`,
    userNotes && `The dancer's own notes: ${userNotes}`,
  ].filter(Boolean).join('\n')
  const content = embed.image
    ? [{ type: 'image', source: { type: 'base64', ...embed.image } }, { type: 'text', text }]
    : [{ type: 'text', text }]

  const client = new Anthropic()
  try {
    const msg = await client.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 2000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    })
    if (msg.stop_reason === 'refusal') return Response.json({ error: 'Claude declined to tag this one.' }, { status: 422 })
    const textBlock = msg.content.filter((b) => b.type === 'text').pop()
    if (!textBlock) return Response.json({ error: 'No suggestion came back.' }, { status: 502 })
    const s = JSON.parse(textBlock.text)
    if (!CATEGORIES.includes(s.category)) s.category = 'Concept/Drill'
    s.tags = (s.tags || []).map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 6)
    return Response.json({ suggestion: s, caption: embed.caption, usedImage: !!embed.image })
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return Response.json({ error: 'The Anthropic API key on the server is invalid.' }, { status: 500 })
    if (error instanceof Anthropic.RateLimitError) return Response.json({ error: 'Rate limited, try again in a minute.' }, { status: 429 })
    if (error instanceof Anthropic.APIError) return Response.json({ error: `Claude API error ${error.status}.` }, { status: 502 })
    if (error instanceof SyntaxError) return Response.json({ error: 'Could not read the suggestion.' }, { status: 502 })
    throw error
  }
}
