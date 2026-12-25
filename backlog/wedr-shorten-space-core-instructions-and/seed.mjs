import { lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

if (process.argv.length !== 3 || !process.argv[2].trim()) {
  console.error('Usage: node seed.mjs <empty-directory>')
  process.exit(1)
}

const root = resolve(process.argv[2])
if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory() || readdirSync(root).length) {
  console.error('Choose an existing, empty directory for the studio sample.')
  process.exit(1)
}

const files = {
  'Home.md': `# Home

## Tern Studio

This winter we are making a pocket guide to the harbor and a set of postcards.

- [[Projects/Harbor/Brief]] covers the walking route and print schedule.
- [[Inbox/Paper samples]] records our first impressions of the swatches.
- [[Projects/Postcards/Sketches]] collects ideas for the market stall.
`,
  'Projects/Harbor/Brief.md': `# Brief

Harbor is a folding guide to a 45-minute walk from the ferry pier to the old lighthouse.
The map goes on the front and six short stories go on the back.

## Production

See [[Inbox/Paper samples]] for the fold test and [[Projects/Harbor/Print decision]] for the approved order.

- [x] Walk the route at low tide
- [ ] Approve the cover proof 📅 2027-01-12
- [ ] Check the lighthouse caption
`,
  'Projects/Harbor/Print decision.md': `# Print decision

We approved 240 copies of Harbor on recycled paper. At €2 per copy, this is the largest run that fits our €480 print budget.

## Delivery

- [ ] Confirm the pickup slot 📅 2027-01-15
`,
  'Projects/Postcards/Sketches.md': `# Sketches

Pair the striped awning at the fish market with the blue ferry from [[Projects/Harbor/Brief]].

## Artwork

- [ ] Scan the ferry sketch 📅 2027-01-12
- [ ] Mix a darker blue
`,
  'Inbox/Paper samples.md': `# Paper samples

The recycled sheet folded cleanly across the map. The coated sample cracked at the corners.
Both held the fine blue lines in the lighthouse drawing.
`,
  'Inbox/Market invitation.txt': `The winter print market is on 23 January 2027 in the ferry hall.
Each studio gets a two-metre table. Set up from 09:00 for a 10:00 opening.
`,
  'Inbox/Shop requests.csv': `shop,item,quantity
Pier Books,Harbor,60
Signal House,Harbor,35
Pier Books,Postcards,20
`,
  'Views/Harbor tasks.view.md': `- View: tasks
- Settings: {"folder":"Projects/Harbor","date":"Any date","status":"Open","group":"Note"}
`,
  'Views/Studio graph.view.md': `- View: graph
- Settings: {"source":"Inbox/Paper samples.md","scope":"all","panel":true,"folderColors":true,"arrows":true}
`,
}

for (const [path, content] of Object.entries(files)) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content, { flag: 'wx' })
}
