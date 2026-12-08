#!/usr/bin/env python3
"""Regenerate the GapWatch icon set. Usage: python3 scripts/brand/make-icons.py <out-dir>
Then copy icon, android-icon-*, splash-icon and favicon into assets/images and store-icon-512 into docs/dapp-store/icon-512.png."""
from PIL import Image, ImageDraw, ImageFilter
import sys
S=4096  # draw big, downscale
NIGHT=(11,14,26,255); PURPLE=(153,69,255); GREEN=(20,241,149); INK=(232,236,245)

def lerp(a,b,t): return tuple(int(a[i]+(b[i]-a[i])*t) for i in range(3))

def mark(size, mono=False, scale=1.0):
    """The GapWatch mark on a transparent canvas: a crescent and two candles with a gap between them."""
    im=Image.new('RGBA',(size,size),(0,0,0,0))
    d=ImageDraw.Draw(im)
    c=size/2; u=size*scale/100  # unit
    # left candle (the real share price), lower
    lx0,lx1=c-30*u,c-8*u; ly0,ly1=c-2*u,c+30*u
    # right candle (the token on Solana), higher: the gap
    rx0,rx1=c+8*u,c+30*u; ry0,ry1=c-30*u,c-4*u
    def grad_rect(box,col0,col1,r):
        x0,y0,x1,y1=[int(v) for v in box]
        g=Image.new('RGBA',(x1-x0,y1-y0))
        gd=ImageDraw.Draw(g)
        for y in range(y1-y0):
            col=lerp(col0,col1,y/max(1,(y1-y0-1)))
            gd.line([(0,y),(x1-x0,y)],fill=col+(255,))
        m=Image.new('L',g.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,g.size[0]-1,g.size[1]-1],radius=int(r),fill=255)
        im.paste(g,(x0,y0),m)
    w=int(3.2*u)
    if mono:
        W=(255,255,255,255)
        d.line([(c-19*u,ly0-12*u),(c-19*u,ly1+8*u)],fill=W,width=w)
        d.line([(c+19*u,ry0-8*u),(c+19*u,ry1+12*u)],fill=W,width=w)
        d.rounded_rectangle([lx0,ly0,lx1,ly1],radius=4*u,fill=W)
        d.rounded_rectangle([rx0,ry0,rx1,ry1],radius=4*u,fill=W)
    else:
        d.line([(c-19*u,ly0-12*u),(c-19*u,ly1+8*u)],fill=PURPLE+(255,),width=w)
        d.line([(c+19*u,ry0-8*u),(c+19*u,ry1+12*u)],fill=GREEN+(255,),width=w)
        grad_rect((lx0,ly0,lx1,ly1),(180,120,255),PURPLE,4*u)
        grad_rect((rx0,ry0,rx1,ry1),(120,255,200),GREEN,4*u)
    # dashed gap guide between the candle tops
    col=(255,255,255,255) if mono else INK+(200,)
    x=lx1+2*u
    while x<rx0-1*u:
        d.line([(x,ly0),(min(x+3*u,rx0-2*u),ly0)],fill=col,width=int(1.6*u)); x+=5.5*u
    x=lx1+2*u
    while x<rx0-1*u:
        d.line([(x,ry0),(min(x+3*u,rx0-2*u),ry0)],fill=col,width=int(1.6*u)); x+=5.5*u
    # crescent (after hours), top-left
    mc=(c-26*u,c-27*u); R=9*u
    moon=Image.new('L',(size,size),0); md=ImageDraw.Draw(moon)
    md.ellipse([mc[0]-R,mc[1]-R,mc[0]+R,mc[1]+R],fill=255)
    md.ellipse([mc[0]-R+5*u,mc[1]-R-3*u,mc[0]+R+5*u,mc[1]+R-3*u],fill=0)
    im.paste((255,255,255,255) if mono else (245,165,36,255),(0,0),moon)
    return im

def background(size, rounded=False):
    bg=Image.new('RGBA',(size,size),NIGHT)
    glow=Image.new('RGBA',(size,size),(0,0,0,0)); gd=ImageDraw.Draw(glow)
    gd.ellipse([size*0.15,size*0.15,size*0.85,size*0.85],fill=PURPLE+(70,))
    glow=glow.filter(ImageFilter.GaussianBlur(size*0.12))
    bg.alpha_composite(glow)
    if rounded:
        m=Image.new('L',(size,size),0); ImageDraw.Draw(m).rounded_rectangle([0,0,size-1,size-1],radius=int(size*0.22),fill=255)
        out=Image.new('RGBA',(size,size),(0,0,0,0)); out.paste(bg,(0,0),m); return out
    return bg

out=sys.argv[1]
import os; os.makedirs(out, exist_ok=True)
def full(size, scale):
    bg=background(S); bg.alpha_composite(mark(S,scale=scale)); return bg.resize((size,size),Image.LANCZOS)
full(1024,0.95).save(f'{out}/icon.png')
full(512,0.95).save(f'{out}/store-icon-512.png')
# adaptive: foreground in the 66% safe zone, transparent; background separate
mark(S,scale=0.72).resize((512,512),Image.LANCZOS).save(f'{out}/android-icon-foreground.png')
background(S).resize((512,512),Image.LANCZOS).save(f'{out}/android-icon-background.png')
mark(S,mono=True,scale=0.72).resize((512,512),Image.LANCZOS).save(f'{out}/android-icon-monochrome.png')
mark(S,scale=1.0).resize((456,456),Image.LANCZOS).save(f'{out}/splash-icon.png')
full(48,0.95).save(f'{out}/favicon.png')
# Android status-bar notification icon: white silhouette on transparent, tinted by the system.
mark(S,mono=True,scale=0.95).resize((96,96),Image.LANCZOS).save(f'{out}/notification-icon.png')
