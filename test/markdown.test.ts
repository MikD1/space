import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, changeTask, destination, firstHeading, parseMarkdown, patch, validDate } from '../shared/markdown.ts'
import { windowTest } from './browser.ts'

test('headings, links and tasks share original UTF-16 ranges, ignoring examples and escaped links', () => {
  const text = '\ufeff~~~md\r\n# Skip\r\n- [x] [[No]]\r\n~~~\r\n' +
    '  #  🏠 Home  ### \r\n\r\n> [[A/One]] and `[[No]]` and \\[[No]]\n\n' +
    '<script>[[No]]</script>\n\n## Section\n  1. [X] **See** [[One]] 📅 2028-02-29 \t\r\n'
  const {root, headings, links, tasks} = parseMarkdown(text, 'A/Diary.md')
  const h1 = firstHeading(text)!
  assert.equal(h1.text, '🏠 Home')
  assert.equal(patch(text, [{...h1, insert: 'Renamed'}]), text.replace('🏠 Home', 'Renamed'))
  assert.deepEqual(headings.map(h => h.text), ['🏠 Home', 'Section'])
  assert.deepEqual(links.map(l => [l.path, text.slice(l.from, l.to)]), [['A/One.md','A/One'], ['One.md','One']])
  assert.equal(root.children.filter(child => child.type === 'blockquote').length, 1)
  assert.equal(tasks.length, 1)
  const task = tasks[0]
  assert.equal(task.heading, 'Section')
  assert.equal(task.text, '**See** [[One]]')
  assert.equal(task.done, true)
  assert.equal(task.due, '2028-02-29')
  assert.equal(text.slice(task.from, task.to), '  1. [X] **See** [[One]] 📅 2028-02-29 \t')
  assert.equal(text.slice(task.box, task.box + 3), '[X]')
})

test('repair the destination only, including reference definitions and encoded literal file names', () => {
  const text = '![a](<../Photo (a).png> "Title") [b](docs/Report%20A.pdf#page=2)\r\n' +
    '[[Places/A & B]] [ref][id] [url](https://site.test) ![x](../../other.png)\r\n\r\n[id]: x.md'
  const {links} = parseMarkdown(text, 'Notes/Here.md')
  assert.deepEqual(links.map(l => l.path), ['Photo (a).png', 'Notes/docs/Report A.pdf', 'Places/A & B.md', 'Notes/x.md'])
  const moved = patch(text, links.map(link => ({
    ...link, insert: destination(link, 'Moved/There.md', link.path.replace('Places/', 'New/'))
  })))
  assert.equal(moved, text.replace('Photo (a)', 'Photo%20%28a%29').replace('(docs/', '(../Notes/docs/')
    .replace('Places/', 'New/').replace(': x.md', ': ../Notes/x.md'))
  assert.throws(() => patch('text', [{from: 0, to: 2, insert: ''}, {from: 1, to: 3, insert: ''}]))
})

test('renamed notes with literal brackets round-trip through wiki destinations', () => {
  const text = 'See [[Old]] and [[Other]].'
  const [link] = parseMarkdown(text).links
  for (const path of ['Plan [A].md', 'Folder [A]/[Project [B]].md', 'End].md', 'Start[.md', 'Mix][.md']) {
    const insert = destination(link, '', path)
    const result = patch(text, [{...link, insert}])
    if (path === 'Plan [A].md') assert.equal(result, 'See [[Plan [A]]] and [[Other]].')
    assert.deepEqual(parseMarkdown(result).links.map(item => item.path), [path, 'Other.md'])
  }
})

test('task edits target one checkbox or calendar suffix while preserving Markdown and mixed line endings', () => {
  const first = '- [ ] **Try** [[A]]\t📅 2026-12-31  '
  const text = [first, first, '- [X] 📅 2026-01-02 is in the text', '- [ ] Invalid 📅 2026-02-29'].join('\r\n') + '\n'
  const [a, b, c, d] = parseMarkdown(text).tasks
  assert.equal(a.heading, '')
  assert.equal(c.due, null)
  assert.equal(d.due, null)
  assert.equal(changeTask(text, b.box, {postpone: true}), first + '\r\n' +
    text.slice(first.length + 2).replace('2026-12-31', '2027-01-01'))
  assert.equal(changeTask(text, a.box, {done: true}), text.replace('[ ]', '[x]'))
  assert.equal(changeTask(text, a.box, {due: null}), text.replace('\t📅 2026-12-31', ''))
  assert.equal(changeTask(text, c.box, {done: false}), text.replace('[X]', '[ ]'))
  assert.equal(changeTask(text, d.box, {due: '2028-02-29'}), text.replace('2026-02-29', '2026-02-29 📅 2028-02-29'))
  assert.throws(() => changeTask(text, c.box, {postpone: true}))
  assert.throws(() => changeTask(text, a.box + 1, {done: true}))
  assert.throws(() => changeTask(text, b.box, {due: '2026-02-30'}))
  assert.equal(validDate('2026-3-7'), false)
  assert.equal(addDays('2028-02-28'), '2028-02-29')
})

test('reading controls edit in place and a passage stays selected between modes', async t => {
  const initial = '# Page\r\n\r\nA **passage** here.\n\n- [ ] Keep 📅 2026-12-31  \r\n'
  const {page, file, button, read} = await windowTest(t, {'Page.md': initial})
  await file('Page').click()
  await button('Postpone one day').click()
  await page.getByTitle('2027-01-01').waitFor()
  await button('Change due date').click()
  await button('Remove date').click()
  await button('Set due date').click()
  await page.getByLabel('Due date', {exact: true}).fill('2027-03-10')
  await button('Apply date').click()
  await page.getByTitle('2027-03-10').waitFor()
  await page.getByLabel('Complete Keep').click()
  await page.getByLabel('Reopen Keep').waitFor()
  assert.equal(await button('Postpone one day').count(), 0)
  await page.locator('article strong').dblclick()
  await button('Edit Markdown').click()
  await page.getByRole('textbox', {name: 'Markdown'}).waitFor()
  assert.equal(await page.evaluate(() => String(getSelection())), 'passage')
  await button('Read note').click()
  await page.getByRole('article').waitFor()
  assert.equal(await page.evaluate(() => String(getSelection())), 'passage')
  assert.equal(read('Page.md'), initial.replace('[ ]', '[x]').replace('2026-12-31', '2027-03-10'))
})
