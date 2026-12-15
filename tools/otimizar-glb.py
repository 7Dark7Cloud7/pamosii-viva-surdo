#!/usr/bin/env python3
"""Comprime as texturas embutidas em app/assets/agatha-mpfb-rig.glb sem alterar
geometria, 55 ossos, UVs ou morph targets. Reduz ~13,8 MB para ~5 MB."""
import io
import json
import os
import struct
from PIL import Image

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
GLB_PATH = os.path.join(REPO, 'app', 'assets', 'agatha-mpfb-rig.glb')

TARGETS = {
    'young_darkskinned_female_diffuse': (1024, 'JPEG', 84),
    'camisola-verde': (512, 'JPEG', 84),
    'shoes05_diffuse': (256, 'JPEG', 75),
    'teeth': (256, 'JPEG', 78),
    'tongue01_diffuse': (256, 'JPEG', 78),
    'female_casualsuit01_normal': (512, 'PNG', 0),
    'eyebrow001': (512, 'PNG', 0),
    'eyelashes01': (512, 'PNG', 0),
    'olhos': (256, 'PNG', 0),
}

with open(GLB_PATH, 'rb') as f:
    magic, version, total_len = struct.unpack('<4sII', f.read(12))
    assert magic == b'glTF', f'Not GLB: {magic}'
    json_len, json_type = struct.unpack('<I4s', f.read(8))
    assert json_type == b'JSON'
    gltf = json.loads(f.read(json_len).decode('utf-8'))
    bin_len, bin_type = struct.unpack('<I4s', f.read(8))
    assert bin_type == b'BIN\x00'
    old_bin = f.read(bin_len)

bv_to_img = {}
for idx, im in enumerate(gltf.get('images', [])):
    if 'bufferView' in im:
        bv_to_img[im['bufferView']] = idx

new_bin = bytearray()
for bv_idx, bv in enumerate(gltf.get('bufferViews', [])):
    off = bv.get('byteOffset', 0)
    length = bv['byteLength']
    chunk = old_bin[off:off + length]

    if bv_idx in bv_to_img:
        im_meta = gltf['images'][bv_to_img[bv_idx]]
        name = im_meta.get('name', '')
        cfg = TARGETS.get(name)
        if cfg:
            max_dim, fmt, qual = cfg
            pil_im = Image.open(io.BytesIO(chunk))
            if max(pil_im.size) > max_dim:
                pil_im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
            out = io.BytesIO()
            if fmt == 'JPEG':
                if pil_im.mode in ('RGBA', 'LA', 'P'):
                    pil_im = pil_im.convert('RGB')
                pil_im.save(out, format='JPEG', quality=qual, optimize=True)
                im_meta['mimeType'] = 'image/jpeg'
            else:
                pil_im.save(out, format='PNG', optimize=True)
                im_meta['mimeType'] = 'image/png'
            opt_bytes = out.getvalue()
            if len(opt_bytes) < len(chunk):
                print(f'  {name}: {len(chunk)//1024} KB -> {len(opt_bytes)//1024} KB ({fmt})')
                chunk = opt_bytes

    while len(new_bin) % 4 != 0:
        new_bin.append(0)
    bv['byteOffset'] = len(new_bin)
    bv['byteLength'] = len(chunk)
    new_bin.extend(chunk)

while len(new_bin) % 4 != 0:
    new_bin.append(0)

gltf['buffers'][0]['byteLength'] = len(new_bin)
new_json = json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
while len(new_json) % 4 != 0:
    new_json += b' '

new_total = 12 + 8 + len(new_json) + 8 + len(new_bin)
with open(GLB_PATH, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', version, new_total))
    f.write(struct.pack('<I4s', len(new_json), b'JSON'))
    f.write(new_json)
    f.write(struct.pack('<I4s', len(new_bin), b'BIN\x00'))
    f.write(new_bin)

print(f'GLB optimizado: {total_len/1048576:.2f} MB -> {new_total/1048576:.2f} MB')
