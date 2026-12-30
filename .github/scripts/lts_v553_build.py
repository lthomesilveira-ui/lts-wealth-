from pathlib import Path
import hashlib, json

root = Path(__file__).resolve().parents[2]
release = root / 'releases/v553'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()

mobile = (release / 'index.html').read_text()
if 'src="chat-language.js"' not in mobile:
    mobile = mobile.replace('<script defer src="wealth-chat.js">', '<script defer src="chat-language.js"></script><script defer src="wealth-chat.js">')
(release / 'index.html').write_text(mobile)
app = (release / 'app.html').read_text().replace('V552', 'V553')
(release / 'app.html').write_text(app)
# The single existing release marker is set by the existing presentation model.
for name in ['presentation-guard.js', 'app-sections.js']:
    p = release / name
    p.write_text(p.read_text().replace("'V552'", "'V553'"))

body = (root / 'releases/v552/root.html').read_text().replace('V552', 'V553')
scripts = r'''
<script>
(() => {
  const base=location.pathname.includes('/releases/')?'./':'releases/v553/';
  const style=document.createElement('link');style.rel='stylesheet';style.href=base+'wealth-chat.css';document.head.append(style);
  for(const name of ['lts-review-read.js','review-outbox.js','chat-language.js','chat-root.js','wealth-chat.js']){
    const script=document.createElement('script');script.async=false;script.src=base+name;document.head.append(script);
  }
})();
</script>
'''
body += scripts
(root / 'index.html').write_text(body)
(release / 'root.html').write_text(body)
(root / 'mobile/current.json').write_text(json.dumps({'release':'v553','entry':'../releases/v553/app.html'},indent=2)+'\n')
p=root/'mobile/index.html'
p.write_text(p.read_text().replace('launcher.js?v=552','launcher.js?v=553'))
(release / 'provenance.json').write_text(json.dumps({'release':'v553','base_release':'v552',
    'scope':'Portuguese conversation intents, scoped corrections and explicit receipts; root and mobile share the chat. Financial readers and source records preserved.',
    'authenticated_acceptance':'Tracked separately from synthetic fixtures and publication.'},indent=2)+'\n')

css=release/'wealth-chat.css'
addition='''\n/* V553 conversational choices and deliberate manual fallback. */
#wealthChat .wc-choices{display:flex;flex-wrap:wrap;gap:8px;padding:8px 0}
#wealthChat .wc-choices>small{flex-basis:100%;font-size:13px}
#wealthChat .wc-choice{min-height:44px;max-width:100%;white-space:normal;font-size:15px;overflow-wrap:anywhere}
#wealthChat .wc-manual-picker{margin:10px 0;font-size:13px}
#wealthChat .wc-manual-picker>summary{cursor:pointer;min-height:32px;line-height:32px;color:#526775}
#wealthChat .wc-manual-picker[open]{padding-bottom:8px}
#wealthChat .wc-bulk-scope{width:100%;min-width:0;padding:8px 0}
#wealthChat .wc-bulk-scope p{margin:4px 0 10px;overflow-wrap:anywhere}
'''
if '/* V553 conversational' not in css.read_text():css.write_text(css.read_text()+addition)
files={p.name:sha(p) for p in sorted(release.iterdir()) if p.is_file() and p.name!='manifest.json'}
(release/'manifest.json').write_text(json.dumps({'release':'v553','version':'v553','base_release':'v552','files':files},indent=2)+'\n')
(root/'manifest.json').write_text(json.dumps({'release':'v553','version':'v553','entry':'index.html',
    'immutable_entry':'releases/v553/root.html','mobile_entry':'releases/v553/app.html',
    'files':{'index.html':sha(root/'index.html'),**{'releases/v553/'+n:h for n,h in files.items()},
             'releases/v553/manifest.json':sha(release/'manifest.json')}},indent=2)+'\n')
print(json.dumps({'release':'V553','assets':len(files),'root_sha256':sha(root/'index.html')}))
