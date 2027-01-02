# Packs a finished `vite build` (dist/) into out/ with files of at most 15 MB. Run in bern-city/: python3 tools/pack_build.py
import os,json,shutil,mimetypes,struct
D='dist';O='out';shutil.rmtree(O,ignore_errors=True);os.makedirs(O+'/packs')
shutil.copytree(D+'/assets',O+'/assets');open(O+'/index.html','w').write(open(D+'/index.html').read().replace('<head>','<head>\n<meta name="packs" content="1">',1))
M={'.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.js':'text/javascript','.wasm':'application/wasm'}
packs=[];files={};cur=bytearray(b'BERNCITY PACK 1\n')
def flush():
    global cur
    if len(cur)>16: n=f'p{len(packs)}.bin';open(f'{O}/packs/{n}','wb').write(cur);packs.append({'file':n,'size':len(cur)});cur=bytearray(b'BERNCITY PACK 1\n')
for r,_,fs in sorted(os.walk(D)):
    for f in sorted(fs):
        p=os.path.join(r,f);n=os.path.relpath(p,D)
        if n.startswith('assets/') or n=='index.html':continue
        b=open(p,'rb').read()
        if f.endswith('.glb'):
            j=json.loads(b[20:20+struct.unpack('<I',b[12:16])[0]])
            ext=[i['uri'] for i in j.get('images',[]) if 'uri' in i and not i['uri'].startswith('data')]
            if ext:print('extern',n,ext[:3])
        if len(cur)+len(b)>15e6:flush()
        files[n]=[len(packs),len(cur),len(b),M.get(os.path.splitext(f)[1],'application/octet-stream')];cur+=b
flush();json.dump({'packs':packs,'files':files},open(O+'/packs/index.json','w'))
print(len(files),packs)
