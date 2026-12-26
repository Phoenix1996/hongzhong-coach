package com.beichen.hongzhong;

import android.net.Uri;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.*;
import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Private app-only bridge, no network requests, and no frame persistence. */
final class VisionBridge {
 private final MainActivity activity;private final WebView web;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private final AtomicBoolean busy=new AtomicBoolean(false);
 private volatile boolean closed=false,ready=false;
 private OnnxDetector detector;
 private final File stored;
 VisionBridge(MainActivity a,WebView w){activity=a;web=w;stored=new File(a.getFilesDir(),"mahjong-yolo26n.onnx");if(stored.isFile())worker.execute(()->loadStored());}
 private byte[] readBounded(InputStream in)throws IOException{
  if(in==null)throw new IOException("No input");try(InputStream input=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[32768];int n,total=0;while((n=input.read(b))>=0){total+=n;if(total>OnnxDetector.MAX_MODEL_BYTES)throw new IOException("Model too large");out.write(b,0,n);}return out.toByteArray();}
 }
 private void loadStored(){try{OnnxDetector next=new OnnxDetector(readBounded(new FileInputStream(stored)));detector=next;ready=true;status("本地模型就绪");}catch(Exception e){ready=false;status("本地模型校验失败，请重新导入");}}
 @JavascriptInterface public boolean modelReady(){return ready&&!closed;}
 @JavascriptInterface public void chooseModel(){if(!closed)activity.runOnUiThread(()->activity.openModelPicker());}
 void importModel(Uri uri){if(closed||uri==null)return;worker.execute(()->{
  OnnxDetector next=null;
  try{byte[] bytes=readBounded(activity.getContentResolver().openInputStream(uri));next=new OnnxDetector(bytes);
   File tmp=new File(stored.getParentFile(),"mahjong-yolo26n.tmp");try(FileOutputStream out=new FileOutputStream(tmp)){out.write(bytes);out.getFD().sync();}
   if(!tmp.renameTo(stored))throw new IOException("Cannot persist model");
   if(detector!=null)detector.close();detector=next;next=null;ready=true;status("模型已通过 SHA256 校验，可以开始识别");
  }catch(Exception e){if(next!=null)next.close();status("模型导入失败：请选择指定版本的原始ONNX文件");}
 });}
 @JavascriptInterface public void infer(String id,String jpeg){
  if(id==null||!id.matches("[0-9]{1,12}"))return;
  if(closed||!ready){reply(id,"{\"error\":\"模型未就绪\"}");return;}
  if(jpeg==null||jpeg.length()>800_000){reply(id,"{\"error\":\"帧过大\"}");return;}
  if(!busy.compareAndSet(false,true)){reply(id,"{\"error\":\"上一帧识别中\"}");return;}
  try {worker.execute(()->{try{JSONArray list=detector.detect(Base64.decode(jpeg,Base64.DEFAULT));JSONObject o=new JSONObject();o.put("detections",list);reply(id,o.toString());}catch(Exception e){reply(id,"{\"error\":\"识别失败\"}");}finally{busy.set(false);}});}catch(RejectedExecutionException e){busy.set(false);}
 }
 private void reply(String id,String data){activity.runOnUiThread(()->{if(!closed)web.evaluateJavascript("window.__hongzhongNativeResult?.("+JSONObject.quote(id)+","+JSONObject.quote(data)+")",null);});}
 private void status(String msg){activity.runOnUiThread(()->{if(!closed)web.evaluateJavascript("window.__hongzhongModelStatus?.("+JSONObject.quote(msg)+")",null);});}
 void shutdown(){closed=true;ready=false;worker.execute(()->{if(detector!=null){detector.close();detector=null;}});worker.shutdown();}
}
