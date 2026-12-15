#!/usr/bin/env python3
"""Optimiza um ficheiro VRM (glTF 2.0 binário) para app/assets/agatha-lady.glb.
- Imprime os ossos J_Bip_*, malhas, materiais e morph targets encontrados.
- Redimensiona e comprime texturas embutidas (JPEG para opacas, PNG optimizado para transparência)
  mantendo o esqueleto, geometria, UVs e blendshapes intactos.
"""
import io
import json
import os
import struct
import sys
from PIL import Image

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(REPO, 'tools', 'fonte', 'vita-raw.vrm')
DST = os.path.join(REPO, 'app', 'assets', 'agatha-lady.glb')

if not os.path.exists(SRC):
    print(f'ERRO: {SRC} não existe')
    sys.exit(1)

with open(SRC, 'rb') as f:
    magic, version, total_len = struct.unpack('<4sII', f.read(12))
    assert magic == b'glTF', f'Not GLB: {magic}'
    json_len, json_type = struct.unpack('<I4s', f.read(8))
    assert json_type == b'JSON'
    gltf = json.loads(f.read(json_len).decode('utf-8'))
    bin_len, bin_type = struct.unpack('<I4s', f.read(8))
    assert bin_type == b'BIN\x00'
    old_bin = f.read(bin_len)

nodes = gltf.get('nodes', [])
bones = [n.get('name', '') for n in nodes if 'J_Bip_' in n.get('name', '')]
print(f'Bones J_Bip_* ({len(bones)}):', ', '.join(bones[:25]), '...')

meshes = gltf.get('meshes', [])
print(f'Meshes ({len(meshes)}):', ', '.join(m.get('name', '?') for m in meshes))
morphs = []
for m in meshes:
    extras = m.get('extras', {})
    tn = extras.get('targetNames') or []
    if tn:
        morphs.extend(tn)
    for p in m.get('primitives', []):
        pe = p.get('extras', {})
        if pe.get('targetNames'):
            morphs.extend(pe['targetNames'])
morphs = list(dict.fromkeys(morphs))
print(f'Morph targets ({len(morphs)}):', ', '.join(morphs[:30]))

mats = gltf.get('materials', [])
print(f'Materials ({len(mats)}):', ', '.join(m.get('name', '?') for m in mats))

# Mapear thumbnail do VRM (se existir) para ignorar / remover peso
vrm_meta = gltf.get('extensions', {}).get('VRM', {}).get('meta', {})
thumb_tex_idx = vrm_meta.get('texture')
thumb_img_idx = None
if isinstance(thumb_tex_idx, int) and thumb_tex_idx < len(gltf.get('textures', [])):
    thumb_img_idx = gltf['textures'][thumb_tex_idx].get('source')

bv_to_img = {}
for idx, im in enumerate(gltf.get('images', [])):
    if 'bufferView' in im:
        bv_to_img[im['bufferView']] = idx

def tem_alpha_real(pil_im):
    if pil_im.mode in ('RGBA', 'LA'):
        alpha = pil_im.getchannel('A')
        mn, mx = alpha.getextrema()
        return mn < 250
    if pil_im.mode == 'P' and 'transparency' in pil_im.info:
        return True
    return False

new_bin = bytearray()
for bv_idx, bv in enumerate(gltf.get('bufferViews', [])):
    off = bv.get('byteOffset', 0)
    length = bv['byteLength']
    chunk = old_bin[off:off + length]

    if bv_idx in bv_to_img:
        img_idx = bv_to_img[bv_idx]
        im_meta = gltf['images'][img_idx]
        name = im_meta.get('name', f'img_{img_idx}')
        if img_idx == thumb_img_idx:
            # Reduzir thumbnail para 64x64 JPEG pequeno
            try:
                pil_im = Image.open(io.BytesIO(chunk)).convert('RGB')
                pil_im.thumbnail((64, 64), Image.Resampling.LANCZOS)
                out = io.BytesIO()
                pil_im.save(out, format='JPEG', quality=60, optimize=True)
                chunk = out.getvalue()
                im_meta['mimeType'] = 'image/jpeg'
            except Exception:
                pass
        else:
            try:
                pil_im = Image.open(io.BytesIO(chunk))
                has_alpha = tem_alpha_real(pil_im)
                is_face_or_skin = any(k in name.lower() for k in ('face', 'skin', 'body', 'iris', 'eye', 'mouth'))
                max_dim = 1024 if (is_face_or_skin and not has_alpha) else 512
                if max(pil_im.size) > max_dim:
                    pil_im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
                out = io.BytesIO()
                if not has_alpha:
                    if pil_im.mode != 'RGB':
                        pil_im = pil_im.convert('RGB')
                    pil_im.save(out, format='JPEG', quality=80, optimize=True)
                    opt_bytes = out.getvalue()
                    if len(opt_bytes) < len(chunk):
                        print(f'  [JPEG] {name}: {len(chunk)//1024}KB -> {len(opt_bytes)//1024}KB')
                        chunk = opt_bytes
                        im_meta['mimeType'] = 'image/jpeg'
                else:
                    if pil_im.mode not in ('RGBA', 'LA'):
                        pil_im = pil_im.convert('RGBA')
                    pil_im.save(out, format='PNG', optimize=True)
                    opt_bytes = out.getvalue()
                    if len(opt_bytes) < len(chunk):
                        print(f'  [PNG ] {name}: {len(chunk)//1024}KB -> {len(opt_bytes)//1024}KB')
                        chunk = opt_bytes
                        im_meta['mimeType'] = 'image/png'
            except Exception as ex:
                print(f'  [WARN] {name}: {ex}')

    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    bv['byteOffset'] = len(new_bin)
    bv['byteLength'] = len(chunk)
    new_bin.extend(chunk)

while len(new_bin) % 4 != 0:
    new_bin.append(0)

# Remover extensões não usadas pelo GLTFLoader padrão (mantendo VRM apenas se necessário, ou limpando extensões pesadas)
gltf['buffers'][0]['byteLength'] = len(new_bin)
new_json = json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
while len(new_json) % 4 != 0:
    new_json += b' '

new_total = 12 + 8 + len(new_json) + 8 + len(new_bin)
with open(DST, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', version, new_total))
    f.write(struct.pack('<I4s', len(new_json), b'JSON'))
    f.write(new_json)
    f.write(struct.pack('<I4s', len(new_bin), b'BIN\x00'))
    f.write(new_bin)

print(f'GLB optimizado: {total_len/1048576:.2f} MB -> {new_total/1048576:.2f} MB ({DST})')
