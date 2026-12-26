package com.beichen.hongzhong;

import ai.onnxruntime.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import org.json.*;
import java.nio.FloatBuffer;
import java.security.MessageDigest;
import java.util.*;

/** Adapter for the exact, independently imported and SHA-pinned Mahjong-YOLO 26n ONNX. */
final class OnnxDetector implements AutoCloseable {
 static final int MAX_MODEL_BYTES=10_500_000;
 static final String MODEL_SHA="e810bd3017181b5ed60696bbe23148a8750b1654a25567818fbf0a336c6cffe0";
 private static final int SIZE=640;
 private final OrtEnvironment env=OrtEnvironment.getEnvironment();
 private final OrtSession session;
 static String sha256(byte[] data) throws Exception {
  byte[] hash=MessageDigest.getInstance("SHA-256").digest(data);StringBuilder b=new StringBuilder();for(byte v:hash)b.append(String.format(Locale.ROOT,"%02x",v&255));return b.toString();
 }
 OnnxDetector(byte[] bytes) throws Exception {
  if(bytes.length>MAX_MODEL_BYTES||!MODEL_SHA.equals(sha256(bytes)))throw new IllegalArgumentException("Model SHA mismatch");
  try(OrtSession.SessionOptions opts=new OrtSession.SessionOptions()){
   opts.setIntraOpNumThreads(2);opts.setInterOpNumThreads(1);
   session=env.createSession(bytes,opts);
  }
 }
 // Model class order was verified from the ONNX custom metadata, not inferred.
 private static int tile(int label){
  if(label==27)return 27; // 7z = red dragon
  if(label>=35&&label<=37)return 4+9*(label-35); // red fives
  if(label<0||label>=34||label==3||label==7||label==11||label==15||label==19||label==23)return -1;
  if(label<28){int suit=label%4;return suit<3?(label/4)+suit*9:-1;}
  return (label-28)/3+7+((label-28)%3)*9;
 }
 static final class Box {
  final int tile;final float score,x1,y1,x2,y2;
  Box(int tile,float score,float x1,float y1,float x2,float y2){this.tile=tile;this.score=score;this.x1=x1;this.y1=y1;this.x2=x2;this.y2=y2;}
  float iou(Box b){float a=Math.max(0,Math.min(x2,b.x2)-Math.max(x1,b.x1))*Math.max(0,Math.min(y2,b.y2)-Math.max(y1,b.y1));return a/Math.max(0.0001f,(x2-x1)*(y2-y1)+(b.x2-b.x1)*(b.y2-b.y1)-a);}
 }
 JSONArray detect(byte[] jpeg) throws Exception {
  if(jpeg.length==0||jpeg.length>600_000)throw new IllegalArgumentException("Frame size");
  BitmapFactory.Options info=new BitmapFactory.Options();info.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(jpeg,0,jpeg.length,info);
  if(info.outWidth<1||info.outHeight<1||info.outWidth>640||info.outHeight>640)throw new IllegalArgumentException("Frame dimensions");
  Bitmap source=BitmapFactory.decodeByteArray(jpeg,0,jpeg.length);
  if(source==null)throw new IllegalArgumentException("Invalid frame");
  int w=source.getWidth(),h=source.getHeight();float scale=(float)SIZE/Math.max(w,h);int nw=Math.round(w*scale),nh=Math.round(h*scale),left=(SIZE-nw)/2,top=(SIZE-nh)/2;
  Bitmap letter=Bitmap.createBitmap(SIZE,SIZE,Bitmap.Config.ARGB_8888);
  try{
   Canvas canvas=new Canvas(letter);canvas.drawColor(Color.rgb(114,114,114));Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);canvas.drawBitmap(source,null,new Rect(left,top,left+nw,top+nh),paint);
   int[] pixels=new int[SIZE*SIZE];letter.getPixels(pixels,0,SIZE,0,0,SIZE,SIZE);
   float[] input=new float[3*pixels.length];for(int i=0;i<pixels.length;i++){int v=pixels[i];input[i]=Color.red(v)/255f;input[i+pixels.length]=Color.green(v)/255f;input[i+2*pixels.length]=Color.blue(v)/255f;}
   try(OnnxTensor tensor=OnnxTensor.createTensor(env,FloatBuffer.wrap(input),new long[]{1,3,SIZE,SIZE});OrtSession.Result result=session.run(Collections.singletonMap("images",tensor))){
    float[][] raw=((float[][][])result.get(0).getValue())[0];if(raw.length!=42||raw[0].length!=8400)throw new IllegalStateException("Unexpected model output");
    List<Box> candidates=new ArrayList<>();
    for(int i=0;i<raw[0].length;i++){
     float score=0;int cls=-1;for(int c=0;c<38;c++)if(raw[c+4][i]>score){score=raw[c+4][i];cls=c;}if(score<.4f)continue;
     float x1=raw[0][i]-raw[2][i]/2,y1=raw[1][i]-raw[3][i]/2,x2=raw[0][i]+raw[2][i]/2,y2=raw[1][i]+raw[3][i]/2;
     if(!Float.isFinite(x1)||!Float.isFinite(y1)||!Float.isFinite(x2)||!Float.isFinite(y2)||x1>=x2||y1>=y2)continue;
     candidates.add(new Box(tile(cls),score,x1,y1,x2,y2));
    }
    candidates.sort((a,b)->Float.compare(b.score,a.score));List<Box> keep=new ArrayList<>();
    for(Box c:candidates){boolean duplicate=false;for(Box b:keep)if(c.iou(b)>.45f){duplicate=true;break;}if(!duplicate)keep.add(c);if(keep.size()>=160)break;}
    JSONArray list=new JSONArray();
    for(Box b:keep){float x1=(b.x1-left)/nw,x2=(b.x2-left)/nw,y1=(b.y1-top)/nh,y2=(b.y2-top)/nh;
     if(x2<=0||x1>=1||y2<=0||y1>=1)continue;
     JSONObject o=new JSONObject();o.put("tile",b.tile);o.put("confidence",b.score);o.put("x",(x1+x2)/2);o.put("box",new JSONArray(new double[]{x1,y1,x2,y2}));list.put(o);
    }return list;
   }
  }finally{source.recycle();letter.recycle();}
 }
 @Override public void close(){try{session.close();}catch(Exception ignored){}}
}
