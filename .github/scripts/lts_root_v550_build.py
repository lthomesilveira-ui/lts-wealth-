from pathlib import Path
import hashlib,json

root=Path(__file__).resolve().parents[2]
p=root/'releases/v550'
base=(p/'base.html').read_text()
assert hashlib.sha256(base.encode()).hexdigest()=='cca36731258680cc15a73fbad61c90ddf803358b741fd3ef58fefe5419eb688b'
body=base.replace('<title>LTS Wealth · FIX86+ · WIP35</title>','<title>LTS Wealth · V550</title>').replace('WIP35-v136','V550')
body=body.replace('</head>','<style id="lts-root-presentation-550">\n'+(p/'presentation.css').read_text()+'</style></head>',1)
body+='\n<script id="lts-root-model-550">\n'+(p/'presentation-model.js').read_text()+'</script>\n<script id="lts-root-presentation-550-script">\n'+(p/'presentation.js').read_text()+'</script>\n'
for f in ['app.html','index.html']:(p/f).write_text(body)
(root/'index.html').write_text(body)
provenance={'release':'v550','entry':'index.html','public_entry':'https://lthomesilveira-ui.github.io/lts-wealth-/','base_root_git_blob':'a130eafe5f7ee5b7f60a95b5ff988669d0c401d9','base_root_sha256':hashlib.sha256(base.encode()).hexdigest(),'scope':'Root display only; original inline financial code and requests preserved except release labels. No financial data or projection changes.','mobile_entry':'v549 unchanged','wealth_calculation':'suspended; unavailable-value labels only'}
(p/'provenance.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2)+'\n')
files={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(p.iterdir()) if f.is_file() and f.name!='manifest.json'}
manifest={'release':'v550','version':'v550','entry':'index.html','base':'root-v136','files':files}
(p/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
root_manifest={'release':'v550','version':'v550','entry':'index.html','immutable_entry':'releases/v550/app.html','files':{'index.html':files['index.html'],**{'releases/v550/'+name:sha for name,sha in files.items()},'releases/v550/manifest.json':hashlib.sha256((p/'manifest.json').read_bytes()).hexdigest()}}
(root/'manifest.json').write_text(json.dumps(root_manifest,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'root_release':'v550','root_sha256':files['index.html'],'assets':len(files)}))
