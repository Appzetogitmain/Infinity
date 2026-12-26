import bpy, json, math, sys, numpy as np
from mathutils import Vector, Matrix
import utils.transport
import utils.session
args=sys.argv[sys.argv.index('--')+1:]; D,RES,SPP=args[0],int(args[1]),int(args[2]); FR=[int(x) for x in args[3].split(',')] if ',' in args[3] or args[3].isdigit() else list(range(*[int(x) for x in args[3].split(':')]))
J=json.load(open(D+'/logo.json')); CX,CY=631,656; K=100.
def w2(p,z=0): return np.array([(p[0]-CX)/K,-(p[1]-CY)/K,z])
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
sc.render.engine='CYCLES'; cp=bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX','CUDA'):
    try:
        cp.compute_device_type=kind; cp.get_devices(); on=[d for d in cp.devices if d.type==kind]
        if on:
            for d in cp.devices: d.use=d.type==kind
            sc.cycles.device='GPU'; print('GPU',kind); break
    except Exception as e: print(e)
sc.cycles.samples=SPP; sc.cycles.use_denoising=True; sc.cycles.denoiser='OPTIX'; sc.cycles.max_bounces=5; sc.render.use_persistent_data=True
sc.cycles.adaptive_threshold=.03; sc.render.use_border=True; sc.render.use_crop_to_border=False; sc.render.border_min_x,sc.render.border_max_x,sc.render.border_min_y,sc.render.border_max_y=0,1,.28,.92
sc.render.resolution_x=sc.render.resolution_y=RES; sc.render.film_transparent=True; sc.view_settings.view_transform='Standard'
sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'
W=bpy.data.worlds.new('w'); sc.world=W; W.use_nodes=True
bg=next(n for n in W.node_tree.nodes if n.type=='BACKGROUND'); bg.inputs[0].default_value=(.86,.91,1,1); bg.inputs[1].default_value=.42
def mat(name,rgb=None,emit=.35,img=None,rough=.22):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; b=next(n for n in t.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value=rough; b.inputs['Coat Weight'].default_value=.7; b.inputs['Coat Roughness'].default_value=.06; b.inputs['Emission Strength'].default_value=emit
    if img:
        x=t.nodes.new('ShaderNodeTexImage'); x.image=bpy.data.images.load(img); x.extension='EXTEND'; t.links.new(x.outputs[0],b.inputs['Base Color']); t.links.new(x.outputs[0],b.inputs['Emission Color'])
    else: b.inputs['Base Color'].default_value=b.inputs['Emission Color'].default_value=(*rgb,1)
    return m,b
lin=lambda h:[((int(h[i:i+2],16)/255+.055)/1.055)**2.4 if int(h[i:i+2],16)>10 else int(h[i:i+2],16)/255/12.92 for i in (0,2,4)]
NAVY,CYAN,VIO=lin('030B47'),lin('0AA0FF'),lin('3A1CF0')
# --- ribbon: front dome, rounded edges, back
G=np.array(J['grid']); nt,nu,_=G.shape; U=np.linspace(-1,1,nu); TH=.13
dome=TH*np.sqrt(np.clip(1-np.abs(U)**14,0,1)); ring=np.r_[np.arange(nu),np.arange(nu-2,0,-1)]; sign=np.r_[np.ones(nu),-np.ones(nu-2)]; nr=len(ring)
tt=np.linspace(0,1,nt); lift=.26*np.exp(-((tt-.5)/.13)**2)-.16*(np.exp(-(tt/.10)**2)+np.exp(-((1-tt)/.10)**2))
def ribbon(g):
    x=np.linspace(0,1,nt)*g*(nt-1); i=np.minimum(x.astype(int),nt-2); f=(x-i)[:,None,None]; P=G[i]*(1-f)+G[i+1]*f
    z=np.interp(x/(nt-1),tt,lift); tip=np.clip((g-x/(nt-1))/.008,0,1) if g<.999 else np.ones(nt)
    V=np.zeros((nt,nr,3)); Q=P[:,ring]; V[...,0]=(Q[...,0]-CX)/K; V[...,1]=-(Q[...,1]-CY)/K; V[...,2]=z[:,None]+dome[ring]*sign*np.sqrt(tip)[:,None]
    return V.reshape(-1,3)
faces=[(i*nr+j,i*nr+(j+1)%nr,(i+1)*nr+(j+1)%nr,(i+1)*nr+j) for i in range(nt-1) for j in range(nr)]+[tuple(range(nr))[::-1],tuple((nt-1)*nr+j for j in range(nr))]
me=bpy.data.meshes.new('ribbon'); me.from_pydata(ribbon(1).tolist(),[],faces); rb=bpy.data.objects.new('ribbon',me); sc.collection.objects.link(rb)
uv=me.uv_layers.new(); me.shade_smooth()
RM=mat('ink',img=D+'/ink.png',emit=.16,rough=.30); RM[1].inputs['Metallic'].default_value=.55; RM[1].inputs['Coat Weight'].default_value=.5; RM[1].inputs['Coat Roughness'].default_value=.10
li=np.zeros(len(me.loops),int); me.loops.foreach_get('vertex_index',li)
me.materials.append(RM[0])
def set_ribbon(g):
    V=ribbon(g); me.vertices.foreach_set('co',V.ravel()); u=np.c_[(V[:,0]*K+CX)/1254,1-(CY-V[:,1]*K)/1254][li]; uv.data.foreach_set('uv',u.ravel()); me.update()
# --- wall that only receives the shadow
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.62)); bpy.context.object.is_shadow_catcher=True
def area(loc,size,e,col=(1,1,1),sh=False):
    l=bpy.data.lights.new('a','AREA'); l.size=size; l.energy=e; l.color=col; l.use_shadow=sh; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector((0,0,0))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o); return o
def strip(loc,sx,sy,e,col=(1,1,1)):
    o=area(loc,sx,e,col,True); o.data.shape='RECTANGLE'; o.data.size_y=sy; return o
key=strip((-5,8,11),7,7,1000); fill=strip((9,-4,9),2.2,10,420,(.82,.91,1)); rim=strip((0,12,3.5),12,1.2,420); glide=strip((-9,1,9),1.1,12,380)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera=cam; cam.data.sensor_width=36
DIST=34; cam.data.lens=36*DIST/12.54
cl=lambda x:min(1,max(0,x)); ss=lambda x:(lambda t:t*t*t*(t*(6*t-15)+10))(cl(x)); mix=lambda a,b,t:np.asarray(a)*(1-t)+np.asarray(b)*t
def pose(f):
    t=cl((f-1)/43); grow=.35*t+.65*ss(t) if t<1 else 1
    set_ribbon(max(grow,.004)); rb.hide_render=grow<=.004
    k=1-ss((f+16)/70); el=math.radians(-66*k); az=math.radians(-34*k); roll=math.radians(7*k)   # one slow, continuous camera move
    d=Vector((math.sin(az)*math.cos(el),math.sin(el),math.cos(az)*math.cos(el))); tgt=Vector((-1.5*k,1.0*k,0)); dist=DIST*(1-.30*k); cam.location=tgt+d*dist
    zc=d.normalized(); up=Vector((math.sin(roll),math.cos(roll),0)); xc=up.cross(zc).normalized(); yc=zc.cross(xc); cam.matrix_world=Matrix(((xc.x,yc.x,zc.x,cam.location.x),(xc.y,yc.y,zc.y,cam.location.y),(xc.z,yc.z,zc.z,cam.location.z),(0,0,0,1)))
    cam.data.dof.use_dof=k>.02; cam.data.dof.focus_distance=dist; cam.data.dof.aperture_fstop=.12/max(k,.02)
    x=mix(-10,10,ss((f-14)/50)); glide.location=(float(x),1,9); glide.rotation_euler=(-glide.location).to_track_quat('-Z','Y').to_euler()   # softbox reflection glides along the metal
if __name__=='__main__':
    for f in FR:
        pose(f); sc.render.filepath=f'{D}/frames/{RES}_{f:03d}.png'; bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=D+'/splash.blend')
