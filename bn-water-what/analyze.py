import io,json,hashlib,urllib.request
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
from PIL import Image, ImageCms
from math import log2
from statistics import median, pstdev

root=Path(__file__).parent
dest=root/'observations.json'
data=json.loads(dest.read_text()) if dest.exists() else {'records':[],'attempts':[]}
now=datetime.now(ZoneInfo('Asia/Bangkok'))
# Candidate regions only; require visual calibration before reporting river color.
regions={'TA100220':(.30,.60,.65,.82),'TA100218':(.58,.57,.88,.78)}
trial_regions={'TA100220':[(.08,.55,.16,.63),(.19,.54,.27,.62),(.30,.55,.38,.63),(.10,.65,.18,.73),(.23,.65,.31,.73),(.34,.65,.42,.73),(.08,.80,.16,.88),(.22,.81,.30,.89),(.60,.58,.68,.66),(.60,.76,.68,.84)],'TA100218':[(.35,.55,.41,.63),(.43,.54,.49,.62),(.35,.66,.41,.74),(.44,.66,.50,.74),(.54,.84,.60,.92),(.63,.83,.69,.91),(.71,.83,.77,.91),(.80,.67,.86,.75),(.84,.53,.90,.61),(.90,.65,.96,.73)]}
data.setdefault('roi_trials',[])
lab_transform=ImageCms.buildTransformFromOpenProfiles(ImageCms.createProfile('sRGB'),ImageCms.createProfile('LAB'),'RGB','LAB')
for station,roi in regions.items():
    attempt={'station':station,'time':now.isoformat()}
    try:
        req=urllib.request.Request('https://water.cipat.or.th/api.php?action=dwrcam&code='+station,headers={'User-Agent':'BN-WATER-WHAT/1.0'})
        with urllib.request.urlopen(req,timeout=25) as response:
            raw=response.read(10000001)
        if len(raw)>10000000: raise ValueError('image too large')
        digest=hashlib.sha256(raw).hexdigest()
        if not any(t['station']==station and t['hash']==digest for t in data['roi_trials']):
            with Image.open(io.BytesIO(raw)) as im:
                if im.format not in ('JPEG','PNG'): raise ValueError('invalid format')
                im=im.convert('RGB')
                w,h=im.size
                samples=[]
                for i,box in enumerate(trial_regions[station],1):
                    patch=im.crop(tuple(round(v*s) for v,s in zip(box,(w,h,w,h))))
                    pixels=list(patch.getdata())
                    good=[p for p in pixels if max(p)<245 and min(p)>15]
                    rgb=[round(median(p[k] for p in good)) for k in range(3)] if good else None
                    gray=list(patch.convert('L').getdata())
                    gm=median(gray)
                    gray_stats={'median':gm,'std':round(pstdev(gray),3),'mad':median(abs(v-gm) for v in gray),'dark_fraction':round(sum(v<60 for v in gray)/len(gray),4),'bright_fraction':round(sum(v>=235 for v in gray)/len(gray),4)}
                    hist=patch.convert('L').histogram()
                    total=len(gray)
                    hsv=list(patch.convert('HSV').getdata())
                    lab=list(ImageCms.applyTransform(patch,lab_transform).getdata())
                    pw,ph=patch.size
                    edges=[abs(gray[y*pw+x]-gray[y*pw+x-1]) for y in range(ph) for x in range(1,pw)]
                    edges.extend(abs(gray[y*pw+x]-gray[(y-1)*pw+x]) for y in range(1,ph) for x in range(pw))
                    features={'hsv':{'hue_histogram':[sum(1 for p in hsv if j*16<=p[0]<(j+1)*16) for j in range(16)],'saturation_median':median(p[1] for p in hsv),'value_median':median(p[2] for p in hsv)},'lab':{'L':round(median(p[0] for p in lab)*100/255,3),'a':median(p[1] for p in lab)-128,'b':median(p[2] for p in lab)-128},'histogram':{'bins':[sum(hist[j:j+16]) for j in range(0,256,16)],'entropy':round(-sum((n/total)*log2(n/total) for n in hist if n),4)},'texture':{'gradient_median':median(edges) if edges else None}}
                    samples.append({'features':features,'gray':gray_stats,'id':i,'roi':box,'rgb':rgb,'usable_fraction':round(len(good)/len(pixels),4),'dark_fraction':round(sum(max(p)<60 for p in pixels)/len(pixels),4),'bright_fraction':round(sum(max(p)>=245 for p in pixels)/len(pixels),4)})
                eligible=[s for s in samples if s['usable_fraction']>=.7 and s['dark_fraction']<=.15 and s['bright_fraction']<=.1]
                fusion={'eligible_regions':[s['id'] for s in eligible],'region_count':len(eligible),'uv':None,'correlation':None,'clarity_score':None,'status':'awaiting_roi_validation_and_reference_turbidity'}
                if eligible:
                    fusion['features']={'rgb':[median(s['rgb'][k] for s in eligible) for k in range(3)],'gray_median':median(s['gray']['median'] for s in eligible),'contrast':median(s['gray']['std'] for s in eligible),'lab':{k:median(s['features']['lab'][k] for s in eligible) for k in ('L','a','b')},'hsv_saturation':median(s['features']['hsv']['saturation_median'] for s in eligible),'histogram_entropy':median(s['features']['histogram']['entropy'] for s in eligible),'texture_gradient':median(s['features']['texture']['gradient_median'] for s in eligible)}
                data['roi_trials'].append(dict(attempt,hash=digest,regions=samples,fusion=fusion,quality='experimental_not_shadow_validated',method='multi_roi_fusion_v2'))
        if any(r['station']==station and r['hash']==digest for r in data['records']):
            attempt['status']='duplicate'
        else:
            with Image.open(io.BytesIO(raw)) as image:
                if image.format not in ('JPEG','PNG'): raise ValueError('invalid format')
                image.load()
                w,h=image.size
                crop=image.convert('RGB').crop(tuple(round(v*s) for v,s in zip(roi,(w,h,w,h))))
                crop.thumbnail((300,300))
                pixels=list(crop.getdata())
                good=[p for p in pixels if max(p)<245 and min(p)>15]
                if len(good)<100 or len(good)<len(pixels)*.3: raise ValueError('insufficient usable pixels')
                rgb=[round(median([p[i] for p in good])) for i in range(3)]
                data['records'].append(dict(attempt,hash=digest,rgb=rgb,hex='#'+''.join(f'{v:02x}' for v in rgb),roi=roi,quality='uncalibrated',pixels=len(good)))
                attempt['status']='candidate'
    except Exception as e:
        attempt.update(status='error',error=str(e)[:200])
    data['attempts'].append(attempt)
    print(attempt)
dest.write_text(json.dumps(data,ensure_ascii=False,indent=2))
