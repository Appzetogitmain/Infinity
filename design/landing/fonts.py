"""Anek for the landing page: the Latin letters with their weight and width axes, and one word in nine Indian scripts.

python fonts.py <node_modules with @fontsource-variable/anek-*> <out folder>"""
import sys
import os,io
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
S=sys.argv[1]+'/@fontsource-variable/'; O=sys.argv[2]+'/'; os.makedirs(O,exist_ok=True)
def make(src,name,axes,text='',uni=()):
    f=TTFont(S+src); m=f.getBestCmap(); need=set(map(ord,text))|set(uni); miss=[hex(c) for c in need if c not in m]
    o=subset.Options(); o.layout_features=['*']; o.hinting=False; o.name_IDs=['*']; o.notdef_outline=True
    s=subset.Subsetter(o); s.populate(unicodes=[c for c in need if c in m]); s.subset(f); b=io.BytesIO(); f.save(b); b.seek(0)
    f=instancer.instantiateVariableFont(TTFont(b),axes); f.flavor='woff2'; f.save(O+name); print(name,os.path.getsize(O+name),'bytes',[a.axisTag for a in f['fvar'].axes] if 'fvar' in f else 'fixed','missing' if miss else '',miss or '')
L=list(range(0x20,0x7f))+[0xa0,0xa9,0xb7,0xd7,0x2013,0x2014,0x2018,0x2019,0x201c,0x201d,0x2022,0x2026]
make('anek-latin/files/anek-latin-latin-standard-normal.woff2','anek-latin.woff2',{'wght':(400,800)},uni=L)
make('anek-latin/files/anek-latin-latin-ext-standard-normal.woff2','anek-rupee.woff2',{'wght':(400,800)},uni=[0x20b9])
W=dict(devanagari='अनंत',bangla='অনন্ত',telugu='అనంతం',tamil='அனந்தம்',gujarati='અનંત',kannada='ಅನಂತ',malayalam='അനന്തം',odia='ଅନନ୍ତ',gurmukhi='ਅਨੰਤ')
R=dict(bangla='bengali',odia='oriya')
for s,t in W.items(): make(f'anek-{s}/files/anek-{s}-{R.get(s,s)}-standard-normal.woff2',f'anant-{s}.woff2',{'wght':700,'wdth':100},text=t)
