// Native inference adapter: no camera or gallery bytes leave the app.
export function nativeVision() {
 const bridge=window.HongzhongNative;if(!bridge)return null;
 let seq=0;const pending=new Map();
 window.__hongzhongNativeResult=(id,json)=>{const p=pending.get(id);if(!p)return;pending.delete(id);clearTimeout(p.timer);try{const r=JSON.parse(json);if(r.error)p.reject(Error(r.error));else p.resolve(r.detections)}catch(e){p.reject(e)}};
 return {
  available:()=>bridge.modelReady(),
  importModel:()=>bridge.chooseModel(),
  downloadModel:()=>bridge.downloadModel(),
  loading:()=>bridge.modelLoading(),
  detect(data){if(!bridge.modelReady())return Promise.reject(Error('请先导入模型'));
   const cv=document.createElement('canvas');cv.width=data.width;cv.height=data.height;cv.getContext('2d').putImageData(data,0,0);
   const jpg=cv.toDataURL('image/jpeg',.87).split(',')[1];const id=String(++seq);
   return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(Error('识别超时'))},5000);pending.set(id,{resolve,reject,timer});try{bridge.infer(id,jpg)}catch(e){clearTimeout(timer);pending.delete(id);reject(e)}});
  }
 };
}
