package com.beichen.hongzhong;
import android.Manifest;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.util.*;

public final class MainActivity extends Activity {
 private static final String HOST="appassets.androidplatform.net";
 private static final Set<String> ASSETS=Collections.unmodifiableSet(new HashSet<>(Arrays.asList("index.html","app.mjs","style.css","engine.mjs","vision.mjs","regions.mjs","native-vision.mjs","update-ui.mjs")));
 private WebView web; private VisionBridge vision;private PublicUpdater updates;
 private PermissionRequest pendingCamera;
 private ValueCallback<Uri[]> pendingFile;
 private boolean active;
 private boolean fullscreen;
 private void applyFullscreen(){
  if(Build.VERSION.SDK_INT>=30){
   WindowInsetsController controller=getWindow().getInsetsController();
   if(controller!=null){
    if(fullscreen){controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);controller.hide(WindowInsets.Type.systemBars());}
    else controller.show(WindowInsets.Type.systemBars());
   }
  }else{
   View decor=getWindow().getDecorView();
   int mask=View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
   decor.setSystemUiVisibility(fullscreen?(decor.getSystemUiVisibility()|mask):(decor.getSystemUiVisibility()&~mask));
  }
 }
 public final class DisplayBridge{
  @JavascriptInterface public void setFullscreen(boolean enabled){runOnUiThread(()->{if(!active)return;fullscreen=enabled;applyFullscreen();});}
  @JavascriptInterface public void setOrientation(String mode){runOnUiThread(()->{if(!active)return;
   switch(mode){case "landscape":setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);break;
    case "portrait":setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);break;
    case "auto":setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);break;default:break;}
  });}
 }
 @Override public void onConfigurationChanged(Configuration configuration){super.onConfigurationChanged(configuration);applyFullscreen();}
 @Override public void onWindowFocusChanged(boolean hasFocus){super.onWindowFocusChanged(hasFocus);if(hasFocus&&fullscreen)applyFullscreen();}
 private boolean local(Uri uri){return "https".equals(uri.getScheme())&&HOST.equals(uri.getHost())&&uri.getPort()==-1;}
 @Override public void onCreate(Bundle b){super.onCreate(b);web=new WebView(this);setContentView(web);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setBlockNetworkLoads(true);
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){return !local(req.getUrl());}
   @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
    Uri uri=req.getUrl();
    String path=uri.getPath();String name=path!=null&&path.startsWith("/")?path.substring(1):"";
    if(local(uri)&&ASSETS.contains(name)&&"GET".equals(req.getMethod())){
      try {String mime=name.endsWith(".mjs")?"application/javascript":name.endsWith(".css")?"text/css":"text/html";
        return new WebResourceResponse(mime,"UTF-8",getAssets().open(name));
      }catch(IOException e){}
    }
    return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public void onPermissionRequest(PermissionRequest request){runOnUiThread(()->{
    if(!active||!local(request.getOrigin())||!Arrays.equals(request.getResources(),new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE})){request.deny();return;}
    if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED){request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});return;}
    if(pendingCamera!=null)pendingCamera.deny();pendingCamera=request;requestPermissions(new String[]{Manifest.permission.CAMERA},301);
   });}
   @Override public void onPermissionRequestCanceled(PermissionRequest req){if(pendingCamera==req)pendingCamera=null;}
   @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(!active||w!=web||!local(Uri.parse(w.getUrl()))){cb.onReceiveValue(null);return true;}
    if(pendingFile!=null)pendingFile.onReceiveValue(null);pendingFile=cb;
    try {Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("image/*");i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,302);}
    catch(Exception e){pendingFile.onReceiveValue(null);pendingFile=null;}
    return true;
   }
  });
  vision=new VisionBridge(this,web);web.addJavascriptInterface(vision,"HongzhongNative");updates=new PublicUpdater(this);web.addJavascriptInterface(updates,"HongzhongUpdates");web.addJavascriptInterface(new DisplayBridge(),"HongzhongDisplay"); web.loadUrl("https://"+HOST+"/index.html");
 }
 @Override public void onRequestPermissionsResult(int requestCode,String[] perms,int[] grants){super.onRequestPermissionsResult(requestCode,perms,grants);
  if(requestCode==301&&pendingCamera!=null){PermissionRequest req=pendingCamera;pendingCamera=null;
    if(grants.length==1&&grants[0]==PackageManager.PERMISSION_GRANTED&&local(req.getOrigin()))req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else req.deny();}
 }
 @Override protected void onActivityResult(int code,int result,Intent data){super.onActivityResult(code,result,data);
  if(code==303&&result==RESULT_OK&&data!=null&&data.getData()!=null&&"content".equals(data.getData().getScheme())){vision.importModel(data.getData());return;} if(code==302&&pendingFile!=null){Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
   if(uri!=null&&"content".equals(uri.getScheme())){try{String type=getContentResolver().getType(uri);if(type==null||!type.startsWith("image/"))uri=null;}catch(Exception e){uri=null;}}else uri=null;
   pendingFile.onReceiveValue(uri==null?null:new Uri[]{uri});pendingFile=null;}
 }
 void openModelPicker(){if(!active)return;try{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("*/*");i.addCategory(Intent.CATEGORY_OPENABLE);startActivityForResult(i,303);}catch(Exception e){}} @Override protected void onResume(){super.onResume();active=true;if(web!=null)web.onResume();if(updates!=null)updates.checkDaily();}
 @Override protected void onPause(){active=false;if(web!=null){web.evaluateJavascript("document.getElementById('stopCamera')?.click()",null);web.onPause();}super.onPause();}
 @Override protected void onDestroy(){if(pendingFile!=null)pendingFile.onReceiveValue(null);if(pendingCamera!=null)pendingCamera.deny();if(vision!=null)vision.shutdown();if(updates!=null)updates.shutdown();if(web!=null){web.removeJavascriptInterface("HongzhongNative");web.removeJavascriptInterface("HongzhongUpdates");web.removeJavascriptInterface("HongzhongDisplay");web.destroy();}super.onDestroy();}
}
