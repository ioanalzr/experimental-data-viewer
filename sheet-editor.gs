// Lets the session selector app change cells in this Google Sheet. Paste into Extensions › Apps Script
// (the app's Settings page gives you this with your private key filled in), then Deploy › New deployment ›
// Web app, Execute as: Me, Who has access: Anyone. Only someone who has the key can change anything.
const KEY = '{{KEY}}'

function doPost(e) {
  let req
  try { req = JSON.parse(e.postData.contents) } catch (err) { return out({ error: 'bad request' }) }
  if (!KEY || KEY.indexOf('{{') === 0 || req.token !== KEY) return out({ error: 'wrong key' })
  const sheet = SpreadsheetApp.getActive().getSheetByName(req.tab || 'sessions')
  if (!sheet) return out({ error: 'no tab called ' + req.tab })
  const lock = LockService.getScriptLock()
  lock.waitLock(10000)
  try {
    const values = sheet.getDataRange().getValues()
    const head = values[0].map(String)
    const nameCol = head.indexOf('name')
    let row = -1
    for (let i = 1; i < values.length; i++) if (String(values[i][nameCol]).trim() === req.name) { row = i; break }
    if (row < 0) return out({ error: 'no row called ' + req.name })
    Object.keys(req.changes || {}).forEach(function (col) {
      let c = head.indexOf(col)
      if (c < 0) { head.push(col); c = head.length - 1; sheet.getRange(1, c + 1).setNumberFormat('@').setValue(col) }
      sheet.getRange(row + 1, c + 1).setNumberFormat('@').setValue(String(req.changes[col]))
    })
    return out({ ok: true })
  } finally {
    lock.releaseLock()
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}
