import zipfile, hashlib, os
apk = 'android/.build/agatha-viva-surdo-debug.apk'
src = 'app'
z = zipfile.ZipFile(apk)
names = [n for n in z.namelist() if n.startswith('assets/')]
print('assets entries:', len(names))
print('backslashes:', [n for n in names if chr(92) in n])
h = lambda b: hashlib.sha256(b).hexdigest()[:16]
for f in ['index.html','styles.css','app.js','dados.js','maos.js','theme.js','manifest.webmanifest','assets/vivasurdo-logo-icon-512.png','assets/vivasurdo-logo-maskable-512.png']:
    a = 'assets/app/' + f
    got = h(z.read(a)) if a in z.namelist() else 'MISSING'
    print(a, got, '==', h(open(os.path.join(src, f), 'rb').read()))
