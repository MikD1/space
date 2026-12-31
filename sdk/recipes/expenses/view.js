// Use settings.source for a CSV with Description, Category and Amount columns.
const {ui} = Space
const find = selector => document.querySelector(selector)
const dialog = find('dialog')

// HTML fields normalize line breaks. Preserve the CSV spelling until edited.
function field(selector, original) {
  const input = find(selector)
  input.value = original
  const initial = input.value
  return () => input.value === initial ? original : input.value
}

function edit(row) {
  const description = field('#description', row.Description)
  const amount = field('#amount', row.Amount)
  find('dialog p').textContent = ''
  const controls = ui.controls(error => { find('dialog p').textContent = error.message })
  const draft = controls.csvSave('save', row, {
    input:dialog, button:find('#save'), description:'Update travel expense',
    values:() => ({Description:description(), Amount:amount()}),
    saved:() => dialog.close()
  })
  find('#cancel').onclick = () => dialog.close()
  dialog.onclose = draft.close
  dialog.showModal()
}

// Replace the list on refresh. Keep the dialog bound to the row the user opened.
Space.watch({
  load: data => data.csv.open(Space.settings.source, {required:['Description','Category','Amount']}),
  render({rows}) {
    const expenses = rows.filter(row => row.Category === 'Travel')
      .sort((a,b) => Number(b.Amount) - Number(a.Amount))
    const buttons = expenses.map(row => ui.button(row.Description + ' · ' + row.Amount, () => edit(row)))
    find('main > p').textContent = ''
    find('section').replaceChildren(buttons.length ? ui.list(buttons) : ui.empty('No travel expenses.'))
  },
  error(error) {
    find('section').replaceChildren()
    find('main > p').textContent = error.message
  }
})
