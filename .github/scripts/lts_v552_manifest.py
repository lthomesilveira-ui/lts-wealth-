from pathlib import Path
import json,hashlib
root=Path(__file__).resolve().parents[2]
p=root/'releases/v552'
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
files={f.name:sha(f) for f in sorted(p.iterdir()) if f.is_file() and f.name!='manifest.json'}
(p/'manifest.json').write_text(json.dumps({'release':'v552','version':'v552','base_release':'v549','root_base_release':'v551','files':files},indent=2)+'\n')
(root/'manifest.json').write_text(json.dumps({'release':'v552','version':'v552','entry':'index.html','immutable_entry':'releases/v552/root.html','mobile_entry':'releases/v552/app.html','files':{'index.html':sha(root/'index.html'),**{'releases/v552/'+n:h for n,h in files.items()},'releases/v552/manifest.json':sha(p/'manifest.json')}},indent=2)+'\n')
print(json.dumps({'release':'V552','assets':len(files),'root_sha256':sha(root/'index.html')}))
