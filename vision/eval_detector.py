"""Evaluate an explicitly supplied ONNX mahjong detector locally. No remote inference."""
import ast,json,time,argparse
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
import onnxruntime as ort
def detect(session,im,threshold=.4,iou=.45):
  w,h=im.size;ratio=640/max(w,h);nw,nh=round(w*ratio),round(h*ratio);left,top=(640-nw)//2,(640-nh)//2
  canvas=Image.new('RGB',(640,640),(114,114,114));canvas.paste(im.resize((nw,nh),Image.Resampling.BILINEAR),(left,top))
  data=np.array(canvas,dtype=np.float32).transpose(2,0,1)[None]/255
  t=time.perf_counter();raw=session.run(None,{session.get_inputs()[0].name:data})[0][0].T;ms=(time.perf_counter()-t)*1000
  names=ast.literal_eval(session.get_modelmeta().custom_metadata_map['names'])
  scores=raw[:,4:].max(1);cl=raw[:,4:].argmax(1);b=raw[:,:4];xy=np.column_stack([b[:,0]-b[:,2]/2,b[:,1]-b[:,3]/2,b[:,0]+b[:,2]/2,b[:,1]+b[:,3]/2])
  idx=np.flatnonzero(scores>=threshold);idx=idx[np.argsort(scores[idx])[::-1]]
  picks=[]
  while len(idx):
    i=idx[0];picks.append(i);idx=idx[1:]
    if not len(idx):break
    xx=np.maximum(0,np.minimum(xy[i,2],xy[idx,2])-np.maximum(xy[i,0],xy[idx,0]))
    yy=np.maximum(0,np.minimum(xy[i,3],xy[idx,3])-np.maximum(xy[i,1],xy[idx,1]))
    area=(xy[i,2]-xy[i,0])*(xy[i,3]-xy[i,1]);others=(xy[idx,2]-xy[idx,0])*(xy[idx,3]-xy[idx,1]);overlap=xx*yy/(area+others-xx*yy+1e-9)
    idx=idx[overlap<=iou]
  out=[]
  for i in picks:
    x1,y1,x2,y2=(xy[i]-[left,top,left,top])/ratio;label=names[int(cl[i])]
    canonical='z' if label=='7z' else ('5'+label[1] if label in ('0m','0p','0s') else label if len(label)==2 and label[1] in 'mps' else None)
    out.append({'label':label,'canonical':canonical,'score':round(float(scores[i]),3),'box':[round(float(x),1) for x in [x1,y1,x2,y2]]})
  return out,round(ms,1)
def main():
 p=argparse.ArgumentParser();p.add_argument('model');p.add_argument('photos',nargs='+');p.add_argument('--out',type=Path,default=Path('/tmp/hongzhong-data'));args=p.parse_args()
 so=ort.SessionOptions();so.intra_op_num_threads=2;so.inter_op_num_threads=1;s=ort.InferenceSession(args.model,sess_options=so,providers=['CPUExecutionProvider'])
 for f in args.photos:
  im=Image.open(f).convert('RGB');rows,ms=detect(s,im);d=ImageDraw.Draw(im)
  for row in rows:
   b=row['box'];d.rectangle(tuple(b),outline='red',width=2);d.text((b[0],b[1]),row['label']+str(row['score']),fill='red')
  im.save(args.out/(Path(f).stem+'-detected.png'))
  print(Path(f).name,'n',len(rows),'CPU ms',ms,'detections',json.dumps(rows))
if __name__=='__main__':main()
