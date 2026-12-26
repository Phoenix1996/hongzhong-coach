package com.beichen.hongzhong;

import android.net.Uri;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.*;
import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Frames stay in memory. Explicit model download uses only the pinned upstream HTTPS URL. */
final class VisionBridge {
 private static final String MODEL_URL="https://raw.githubusercontent.com/nikmomo/Mahjong-YOLO/c0d407dded10cf7312c95622cb3e3885ed075ae0/models/nano/mahjong-yolo26n.onnx";
 private static final int MODEL_BYTES=9_888_272;
 private final MainActivity activity;private final WebView web;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private final AtomicBoolean busy=new AtomicBoolean(false),loading=new AtomicBoolean(false);
 private volatile boolean closed=false,ready=false;
 private OnnxDetector detector;
 private final File stored;
 VisionBridge(MainActivity a,WebView w){activity=a;web=w;stored=new File(a.getFilesDir(),"mahjong-yolo26n.onnx");if(stored.isFile()){loading.set(true);worker.execute(()->loadStored());}}
 private byte[] readBounded(InputStream in)throws IOException{
  if(in==null)throw new IOException("No input");try(InputStream input=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[32768];int n,total=0;while((n=input.read(b))>=0){if(closed)throw new IOException("Closed");total+=n;if(total>OnnxDetector.MAX_MODEL_BYTES)throw new IOException("Model too large");out.write(b,0,n);}return out.toByteArray();}
 }
 private void loadStored(){String msg;try{OnnxDetector next=new OnnxDetector(readBounded(new FileInputStream(stored)));detector=next;ready=true;msg="本地模型就绪";}catch(Exception e){ready=false;msg="本地模型校验失败，请重新下载或导入";}finally{loading.set(false);}status(msg);}
 @JavascriptInterface public boolean modelReady(){return ready&&!closed;}
 @JavascriptInterface public boolean modelLoading(){return loading.get()&&!closed;}
 @JavascriptInterface public void chooseModel(){if(!closed&&!loading.get())activity.runOnUiThread(()->activity.openModelPicker());}
 @JavascriptInterface public void downloadModel(){
  if(closed||ready||!loading.compareAndSet(false,true))return;
  status("正在下载上游模型（约 9.9 MB）…");
  worker.execute(()->{
   HttpsURLConnection connection=null;String msg;
   try{
    connection=(HttpsURLConnection)new URL(MODEL_URL).openConnection();
    connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(15000);connection.setReadTimeout(20000);
    connection.setRequestMethod("GET");connection.setRequestProperty("Accept","application/octet-stream");connection.setRequestProperty("Accept-Encoding","identity");
    if(connection.getResponseCode()!=200)throw new IOException("Download failed");
    long declared=connection.getContentLengthLong();if(declared!=-1&&declared!=MODEL_BYTES)throw new IOException("Unexpected model size");
    byte[] bytes=readBounded(connection.getInputStream());if(bytes.length!=MODEL_BYTES)throw new IOException("Wrong size");
    status("下载完成，正在校验模型…");install(bytes);msg="模型下载、SHA256 校验和加载成功";
   }catch(Exception e){msg="模型下载或校验失败，可重试或手动导入指定文件";}
   finally{if(connection!=null)connection.disconnect();loading.set(false);}
   status(msg);
  });
 }
 void importModel(Uri uri){if(closed||uri==null||!loading.compareAndSet(false,true))return;status("正在验证模型…");worker.execute(()->{
  String msg;try{install(readBounded(activity.getContentResolver().openInputStream(uri)));msg="模型已通过 SHA256 校验，可以开始识别";}
  catch(Exception e){msg="模型导入失败：请选择指定版本的原始ONNX文件";}
  finally{loading.set(false);}status(msg);
 });}
 private void install(byte[] bytes)throws Exception{
  if(closed)throw new IOException("Closed");
  OnnxDetector next=null;File tmp=new File(stored.getParentFile(),"mahjong-yolo26n.tmp");
  try{next=new OnnxDetector(bytes); // exact SHA256 and real ORT loading
   try(FileOutputStream out=new FileOutputStream(tmp)){out.write(bytes);out.getFD().sync();}
   if(closed||!tmp.renameTo(stored))throw new IOException("Cannot persist model");
   if(detector!=null)detector.close();detector=next;next=null;ready=true;
  }finally{if(next!=null)next.close();if(tmp.exists())tmp.delete();}
 }
 @JavascriptInterface public void infer(String id,String jpeg){
  if(id==null||!id.matches("[0-9]{1,12}"))return;
  if(closed||!ready||loading.get()){reply(id,"{\"error\":\"模型未就绪\"}");return;}
  if(jpeg==null||jpeg.length()>800_000){reply(id,"{\"error\":\"帧过大\"}");return;}
  if(!busy.compareAndSet(false,true)){reply(id,"{\"error\":\"上一帧识别中\"}");return;}
  try{worker.execute(()->{try{JSONArray list=detector.detect(Base64.decode(jpeg,Base64.DEFAULT));JSONObject o=new JSONObject();o.put("detections",list);reply(id,o.toString());}catch(Exception e){reply(id,"{\"error\":\"识别失败\"}");}finally{busy.set(false);}});}catch(RejectedExecutionException e){busy.set(false);}
 }
 private void reply(String id,String data){activity.runOnUiThread(()->{if(!closed)web.evaluateJavascript("window.__hongzhongNativeResult?.("+JSONObject.quote(id)+","+JSONObject.quote(data)+")",null);});}
 private void status(String msg){activity.runOnUiThread(()->{if(!closed)web.evaluateJavascript("window.__hongzhongModelStatus?.("+JSONObject.quote(msg)+")",null);});}
 void shutdown(){closed=true;ready=false;worker.execute(()->{if(detector!=null){detector.close();detector=null;}});worker.shutdown();}
}
