import io,json,hashlib,urllib.request
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
from PIL import Image
from statistics import median

root=Path(__file__).parent
dest=root/'observations.json'
data=json.loads(dest.read_text()) if dest.exists() else {'records':[],'attempts':[]}
now=datetime.now(ZoneInfo('Asia/Bangkok'))
# Candidate regions only; require visual calibration before reporting river color.
regions={'TA100220':(.30,.60,.65,.82),'TA100218':(.58,.57,.88,.78)}
for station,roi in regions.items():
    attempt={'station':station,'time':now.isoformat()}
    try:
        req=urllib.request.Request('https://water.cipat.or.th/api.php?action=dwrcam&code='+station,headers={'User-Agent':'BN-WATER-WHAT/1.0'})
        with urllib.request.urlopen(req,timeout=25) as response:
            raw=response.read(10000001)
        if len(raw)>10000000: raise ValueError('image too large')
        digest=hashlib.sha256(raw).hexdigest()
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
