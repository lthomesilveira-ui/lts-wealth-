from pathlib import Path
import hashlib, json

root = Path(__file__).resolve().parents[2]
release = root / 'releases/v554'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()

for name in ['app.html', 'presentation-guard.js', 'app-sections.js']:
    p = release / name
    p.write_text(p.read_text().replace('V553', 'V554'))
body = (root / 'releases/v553/root.html').read_text().replace('V553', 'V554').replace('releases/v553/', 'releases/v554/')
(root / 'index.html').write_text(body)
(release / 'root.html').write_text(body)
(root / 'mobile/current.json').write_text(json.dumps({'release':'v554','entry':'../releases/v554/app.html'},indent=2)+'\n')
p = root / 'mobile/index.html'
p.write_text(p.read_text().replace('launcher.js?v=553', 'launcher.js?v=554'))
(release / 'provenance.json').write_text(json.dumps({'release':'v554','base_release':'v553',
    'scope':'Explicit one-tap and contextual text acceptance of the displayed suggestion; same chat at root and mobile. Original records, values, dates and financial readers preserved.',
    'authenticated_acceptance':'Tracked separately from synthetic browser behavior and publication.'},indent=2)+'\n')
css = release / 'wealth-chat.css'
addition = '''\n/* V554 explicit acceptance of the current suggestion. */
#wealthChat button.wc-accept-suggestion{display:flex;width:100%;min-height:52px;margin-top:10px;padding:13px 16px;font-size:16px;white-space:normal;text-align:center;touch-action:manipulation}
#wealthChat button.wc-suggestion-link{display:block;width:100%;min-height:44px;text-align:left;white-space:normal;touch-action:manipulation}
@media(min-width:901px){body[data-lts-chat-host="root"] #wealthChatOpen{width:auto;order:0;margin-top:0}}
'''
if '/* V554 explicit acceptance' not in css.read_text():
    css.write_text(css.read_text()+addition)
files = {p.name:sha(p) for p in sorted(release.iterdir()) if p.is_file() and p.name!='manifest.json'}
(release / 'manifest.json').write_text(json.dumps({'release':'v554','version':'v554','base_release':'v553','files':files},indent=2)+'\n')
(root / 'manifest.json').write_text(json.dumps({'release':'v554','version':'v554','entry':'index.html',
    'immutable_entry':'releases/v554/root.html','mobile_entry':'releases/v554/app.html',
    'files':{'index.html':sha(root/'index.html'),**{'releases/v554/'+n:h for n,h in files.items()},
    'releases/v554/manifest.json':sha(release/'manifest.json')}},indent=2)+'\n')
print(json.dumps({'release':'V554','assets':len(files),'root_sha256':sha(root/'index.html')}))
