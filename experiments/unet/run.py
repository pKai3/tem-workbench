"""Bounded fitting and native-resolution inference; held-out labels never select a model."""
from pathlib import Path
import html
import json
import random
import time
import numpy as np
from PIL import Image, ImageDraw
import torch
from .data import IGNORE, load_dataset, normalize, sha, write
from .network import UNet


def device_for(name):
    if name=='auto': name='cuda' if torch.cuda.is_available() else 'mps' if torch.backends.mps.is_available() else 'cpu'
    return torch.device(name)

def sync(device):
    if device.type=='mps':torch.mps.synchronize()
    elif device.type=='cuda':torch.cuda.synchronize()

def arrays(folder,row):
    root=Path(folder)/row['id']
    with Image.open(root/'image.tif') as im:image=np.array(im)
    with Image.open(root/'labels.png') as im:labels=np.array(im)
    if image.shape!=labels.shape or not np.isin(labels,[0,1,IGNORE]).all():raise ValueError('Invalid labels or dimensions.')
    return normalize(image)[0],labels

def positions(size,tile,stride):
    if size<=tile:return [0]
    return sorted(set([*range(0,size-tile+1,stride),size-tile]))

def train(args):
    if min(args.epochs,args.steps,args.batch,args.threads)<1 or args.tile<32 or args.tile%8 or args.base<4 or args.base%4:
        raise ValueError('Positive budgets, tile >=32 divisible by 8, and base divisible by 4 are required.')
    manifest=load_dataset(args.dataset);output=Path(args.output)
    if output.exists():raise ValueError('Choose a new run directory.')
    rows=[r for r in manifest['images'] if r['split']=='train'];loaded=[arrays(args.dataset,r) for r in rows]
    if any(min(x.shape)<args.tile for x,_ in loaded):raise ValueError('Training images must be at least one tile.')
    if not all(sum(r['counts'][name] for r in rows)>0 for name in ['non_beta','beta']):raise ValueError('Both classes need training pixels.')
    output.mkdir(parents=True);torch.set_num_threads(args.threads);random.seed(args.seed);np.random.seed(args.seed);torch.manual_seed(args.seed)
    rng=np.random.default_rng(args.seed);device=device_for(args.device);model=UNet(args.base).to(device)
    optimizer=torch.optim.Adam(model.parameters(),lr=1e-3);criterion=torch.nn.CrossEntropyLoss(ignore_index=IGNORE)
    config={**vars(args),'device_used':str(device),'torch_version':str(torch.__version__),'dataset_sha256':sha(Path(args.dataset)/'manifest.json'),
            'learning_rate':1e-3,'loss':'unweighted CrossEntropyLoss, ignore_index=255','augmentation':'random crops, flips, rotations by 90 degrees',
            'selection':'fixed final epoch; no held-out images used for tuning','train_images':[r['id'] for r in rows]}
    write(output/'config.json',config);history=[];started=time.perf_counter()
    for epoch in range(args.epochs):
        model.train();loss_sum=0
        for step in range(args.steps):
            xs,ys=[],[]
            for _ in range(args.batch):
                for attempt in range(100):
                    x,y=loaded[int(rng.integers(len(loaded)))];h,w=x.shape;top=int(rng.integers(h-args.tile+1));left=int(rng.integers(w-args.tile+1))
                    xx=x[top:top+args.tile,left:left+args.tile];yy=y[top:top+args.tile,left:left+args.tile]
                    if np.any(yy!=IGNORE):break
                else:raise ValueError('Unable to sample labelled pixels.')
                turns=int(rng.integers(4));xx=np.rot90(xx,turns);yy=np.rot90(yy,turns)
                if rng.random()<.5:xx=xx[:,::-1];yy=yy[:,::-1]
                xs.append(xx.copy());ys.append(yy.copy())
            x=torch.from_numpy(np.stack(xs)[:,None]).to(device);y=torch.from_numpy(np.stack(ys).astype(np.int64)).to(device)
            optimizer.zero_grad(set_to_none=True);loss=criterion(model(x),y)
            if not torch.isfinite(loss):raise ValueError('Training loss became nonfinite.')
            loss.backward();optimizer.step();loss_sum+=float(loss.detach().cpu())
        sync(device);row=dict(epoch=epoch+1,loss=loss_sum/args.steps,elapsed_seconds=time.perf_counter()-started);history.append(row)
        print(json.dumps(row),flush=True);write(output/'history.json',history)
    checkpoint=dict(schema='tem-unet-binary-v1',config=config,state_dict={k:v.detach().cpu() for k,v in model.state_dict().items()},
                    optimizer=optimizer.state_dict(),torch_rng=torch.get_rng_state(),numpy_rng=rng.bit_generator.state)
    torch.save(checkpoint,output/'model.pt');print(json.dumps({'checkpoint':str(output/'model.pt'),'seconds':time.perf_counter()-started}),flush=True)

@torch.inference_mode()
def tiled(model,image,tile,device):
    h,w=image.shape;ph,pw=max(h,tile),max(w,tile);padded=np.pad(image,((0,ph-h),(0,pw-w)),mode='edge')
    total=np.zeros((ph,pw),np.float32);weight=np.zeros_like(total)
    window=np.maximum(np.outer(np.hanning(tile),np.hanning(tile)),.05).astype(np.float32)
    for top in positions(ph,tile,tile//2):
        for left in positions(pw,tile,tile//2):
            x=torch.from_numpy(padded[top:top+tile,left:left+tile].copy()[None,None]).to(device)
            probabilities=torch.softmax(model(x),1)[0,1].cpu().numpy()
            total[top:top+tile,left:left+tile]+=probabilities*window;weight[top:top+tile,left:left+tile]+=window
    if not (weight>0).all():raise ValueError('Incomplete tile coverage.')
    out=(total/weight)[:h,:w]
    if not np.isfinite(out).all():raise ValueError('Nonfinite predictions.')
    return out

def metrics(prediction,labels):
    valid=labels!=IGNORE;expected=labels==1;actual=prediction>=.5
    tp=int(np.sum(valid&expected&actual));fp=int(np.sum(valid&~expected&actual));fn=int(np.sum(valid&expected&~actual));tn=int(np.sum(valid&~expected&~actual))
    ratio=lambda a,b:a/b if b else None
    return dict(tp=tp,fp=fp,fn=fn,tn=tn,valid_pixels=int(valid.sum()),ignored_pixels=int((~valid).sum()),
        beta_dice=ratio(2*tp,2*tp+fp+fn),beta_iou=ratio(tp,tp+fp+fn),pixel_agreement=ratio(tp+tn,tp+tn+fp+fn),
        teacher_beta_area_percent=100*ratio(tp+fn,valid.sum()) if valid.any() else None,
        unet_beta_area_percent=100*ratio(tp+fp,valid.sum()) if valid.any() else None)

def preview(image,labels,prediction,path,teacher_cutoff=50):
    raw=np.repeat(np.rint(image*255).astype('uint8')[...,None],3,axis=2);views=[]
    for title,mask in [('Original',None),(f'Weka Beta >={teacher_cutoff:g}%',labels==1),('U-Net Beta >=50%',prediction>=.5)]:
        rgb=raw.copy()
        if mask is not None:
            rgb[mask]=np.rint(rgb[mask]*.45+np.array([0,189,140])*.55).astype('uint8')
            rgb[labels==IGNORE]=np.array([210,90,180])
        frame=Image.fromarray(rgb);frame.thumbnail((640,480));panel=Image.new('RGB',(640,510),(22,28,35));panel.paste(frame,(0,30));ImageDraw.Draw(panel).text((10,8),title,fill='white');views.append(panel)
    montage=Image.new('RGB',(1920,510));[montage.paste(v,(i*640,0)) for i,v in enumerate(views)];montage.save(path)

def predict(args):
    manifest=load_dataset(args.dataset);checkpoint=torch.load(args.checkpoint,map_location='cpu',weights_only=True);config=checkpoint['config']
    if config['dataset_sha256']!=sha(Path(args.dataset)/'manifest.json'):raise ValueError('Checkpoint belongs to a different frozen dataset.')
    output=Path(args.output)
    if output.exists():raise ValueError('Choose a new predictions directory.')
    output.mkdir(parents=True);device=device_for(args.device);torch.set_num_threads(args.threads)
    model=UNet(config['base']).to(device);model.load_state_dict(checkpoint['state_dict']);model.eval();rows=[]
    for row in manifest['images']:
        image,labels=arrays(args.dataset,row);sync(device);start=time.perf_counter();probability=tiled(model,image,config['tile'],device);sync(device);seconds=time.perf_counter()-start
        target=output/row['id'];target.mkdir();Image.fromarray(probability).save(target/'beta-probability.tif')
        # Indexed labels preserve exclusion/ignore; the beta-only mask is a separate binary image.
        predicted=(probability>=.5).astype(np.uint8);predicted[labels==IGNORE]=IGNORE
        Image.fromarray(predicted).save(target/'labels.png');Image.fromarray(((predicted==1)*255).astype(np.uint8)).save(target/'beta-mask.png')
        preview(image,labels,probability,target/'comparison.jpg',manifest.get('recipe',{}).get('beta_cutoff',50))
        result={k:row[k] for k in ['id','name','sample','split','calibration','teacher_self_applied']}
        result.update(metrics(probability,labels),inference_seconds=seconds,preview=row['id']+'/comparison.jpg');rows.append(result)
        print(json.dumps(result),flush=True)
    report=dict(schema='tem-unet-trial-report-v1',meaning='Agreement with frozen Weka pseudo-labels; not accuracy against independently reviewed ground truth',
                dataset_sha256=config['dataset_sha256'],checkpoint_sha256=sha(args.checkpoint),device=str(device),config=config,results=rows)
    write(output/'report.json',report)
    content=['<!doctype html><meta charset="utf-8"><title>Beta U-Net trial</title><style>body{font:16px system-ui;max-width:1500px;margin:32px auto;padding:0 20px;background:#141c25;color:#eee}img{width:100%}table{border-collapse:collapse}td,th{padding:10px;border:1px solid #567}</style><h1>Beta U-Net trial</h1><p>'+html.escape(report['meaning'])+'. Held-out samples: '+html.escape(', '.join(sorted({r['sample'] for r in rows if r['split']=='test'})))+'. Split before tiling; fixed final epoch. Magenta pixels are impurities excluded from fitting and metrics. Area uses material pixels only.</p>']
    content.append('<table><tr><th>Image</th><th>Split</th><th>Beta Dice</th><th>Beta IoU</th><th>Weka Beta area</th><th>U-Net Beta area</th><th>Inference</th></tr>')
    for r in rows:
        content.append('<tr>'+''.join('<td>'+html.escape(str(v))+'</td>' for v in [r['name'],r['split'],round(r['beta_dice'],4) if r['beta_dice'] is not None else 'n/a',round(r['beta_iou'],4) if r['beta_iou'] is not None else 'n/a',f"{r['teacher_beta_area_percent']:.2f}%",f"{r['unet_beta_area_percent']:.2f}%",f"{r['inference_seconds']:.2f}s"] )+'</tr>')
    content.append('</table>')
    for r in rows:content.append('<h2>'+html.escape(r['name']+' · '+r['split'])+'</h2><img src="'+r['preview']+'">')
    (output/'report.html').write_text('\n'.join(content));print('Report: '+str(output/'report.html'),flush=True)
