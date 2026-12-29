from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parents[2]
p=root/'releases/v551'
base=(p/'base.html').read_text()
assert hashlib.sha256(base.encode()).hexdigest()=='8109e6cbd4dd9a566f8ee5a33f60f64ce4b0a4d1f172e326444e14024a2f8e17'
body=base.replace('<title>LTS Wealth · V550</title>','<title>LTS Wealth · V551</title>').replace('V550 · Relatórios executivos','V551 · Relatórios executivos').replace('Versão V550','Versão V551')
body=body.replace('</head>','<style id="lts-root-551">\n'+(p/'presentation.css').read_text()+'</style></head>',1)
body+='\n<script id="lts-root-model-551">\n'+(p/'model.js').read_text()+'</script>\n<script id="lts-root-view-551">\n'+(p/'presentation.js').read_text()+'</script>\n'
for name in ['app.html','index.html']:(p/name).write_text(body)
(root/'index.html').write_text(body)
provenance={'release':'v551','public_entry':'https://lthomesilveira-ui.github.io/lts-wealth-/','base_root_git_blob':'0e3f8ac95ac6fc757c1aa19ba49ed891c3c85250','base_root_sha256':hashlib.sha256(base.encode()).hexdigest(),'scope':'Read-only display: shared current bank position; explicitly scoped projection scenarios; independent retirement calculator; hidden provisional values and dated read stamp. No financial record or projection engine edits.','mobile_entry':'v549 unchanged','retirement_premises':'Only the owner chooses capital, age and rates in the local view; no financial writes or saved automatic choices.'}
(p/'provenance.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2)+'\n')
files={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(p.iterdir()) if f.is_file() and f.name!='manifest.json'}
m={'release':'v551','version':'v551','entry':'index.html','base':'root-v550','files':files}
(p/'manifest.json').write_text(json.dumps(m,ensure_ascii=False,indent=2)+'\n')
r={'release':'v551','version':'v551','entry':'index.html','immutable_entry':'releases/v551/app.html','files':{'index.html':files['index.html'],**{'releases/v551/'+k:v for k,v in files.items()},'releases/v551/manifest.json':hashlib.sha256((p/'manifest.json').read_bytes()).hexdigest()}}
(root/'manifest.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'release':'V551','root_sha256':files['index.html'],'assets':len(files)}))
