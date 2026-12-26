package com.beichen.hongzhong;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import androidx.core.content.FileProvider;
import org.json.*;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/** Only the fixed public GitHub repository is contacted; model and frames never leave the device. */
final class PublicUpdater {
 private static final String OWNER="Phoenix1996", REPO="hongzhong-coach";
 private static final String API="https://api.github.com/repos/"+OWNER+"/"+REPO+"/releases/latest";
 private static final String BASE="https://github.com/"+OWNER+"/"+REPO+"/releases/download/";
 private static final long MAX_APK=150_000_000L,DAY=86_400_000L;
 private final Activity activity;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private final AtomicBoolean busy=new AtomicBoolean(false);
 private final SharedPreferences prefs;
 private volatile boolean closed;
 private File verified;
 private static final Pattern VERSION=Pattern.compile("^v?([0-9]{1,4})\\.([0-9]{1,4})\\.([0-9]{1,4})$");
 PublicUpdater(Activity activity){this.activity=activity;prefs=activity.getSharedPreferences("public_update",Context.MODE_PRIVATE);}
 private static int[] version(String tag){java.util.regex.Matcher m=VERSION.matcher(tag==null?"":tag);if(!m.matches())return null;return new int[]{Integer.parseInt(m.group(1)),Integer.parseInt(m.group(2)),Integer.parseInt(m.group(3))};}
 private static boolean newer(String tag,String current){int[] a=version(tag),b=version(current);if(a==null||b==null)return false;for(int i=0;i<3;i++)if(a[i]!=b[i])return a[i]>b[i];return false;}
 private PackageInfo installed()throws PackageManager.NameNotFoundException{return activity.getPackageManager().getPackageInfo(activity.getPackageName(),Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES);}
 private long code(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
 private static Signature[] signers(PackageInfo p){if(Build.VERSION.SDK_INT>=28)return p.signingInfo==null?null:p.signingInfo.getApkContentsSigners();return p.signatures;}
 private static boolean signaturesMatch(PackageInfo a,PackageInfo b){
  Signature[] x=signers(a),y=signers(b);if(x==null||y==null||x.length==0||x.length!=y.length)return false;
  return new HashSet<>(Arrays.asList(x)).equals(new HashSet<>(Arrays.asList(y)));
 }
 @JavascriptInterface public boolean autoCheck(){return prefs.getBoolean("auto",true);}
 @JavascriptInterface public void setAutoCheck(boolean enabled){prefs.edit().putBoolean("auto",enabled).apply();}
 @JavascriptInterface public void checkUpdates(){check(true);}
 @JavascriptInterface public void installDownloaded(){activity.runOnUiThread(()->installVerified());}
 void checkDaily(){if(autoCheck()&&System.currentTimeMillis()-prefs.getLong("last",0)>=DAY)check(false);}
 private void check(boolean manual){
  if(closed||!busy.compareAndSet(false,true))return;
  worker.execute(()->{try{
   PackageInfo current=installed();JSONObject release=latest();
   prefs.edit().putLong("last",System.currentTimeMillis()).apply();
   if(release==null||release.optBoolean("draft")||release.optBoolean("prerelease")||!newer(release.optString("tag_name"),current.versionName)){if(manual)message("当前没有新的公开正式版。");return;}
   int[] v=version(release.optString("tag_name"));String tag="v"+v[0]+"."+v[1]+"."+v[2];String name=REPO+"-"+tag+"-arm64-v8a.apk";
   JSONArray assets=release.optJSONArray("assets");JSONObject match=null;
   if(assets!=null)for(int i=0;i<assets.length();i++){JSONObject a=assets.getJSONObject(i);if(name.equals(a.optString("name"))) {if(match!=null)throw new IOException("Duplicate asset");match=a;}}
   if(match==null){if(manual)message("发现 "+tag+"，但尚无兼容 APK。");return;}
   String digest=match.optString("digest"),url=match.optString("browser_download_url");long size=match.optLong("size",-1);
   if(!digest.matches("sha256:[a-fA-F0-9]{64}")||!url.equals(BASE+tag+"/"+name)||size<1||size>MAX_APK){if(manual)message("新版缺少可验证的 APK 校验信息，暂不更新。");return;}
   final String hash=digest.substring(7).toLowerCase(Locale.ROOT);
   activity.runOnUiThread(()->{if(!closed&&!activity.isFinishing())new AlertDialog.Builder(activity).setTitle("发现新版本 "+tag).setMessage("来自公开 GitHub Releases，下载后校验 SHA256、包名和签名，再由 Android 安装器确认。").setNegativeButton("稍后",null).setPositiveButton("下载并校验",(d,w)->download(url,size,hash)).show();});
  }catch(Exception e){if(manual)message("暂时无法确认 GitHub 新版本，保留当前应用。");}finally{busy.set(false);}});
 }
 private static HttpsURLConnection connect(String address)throws Exception{
  URL url=new URL(address);if(!"https".equals(url.getProtocol()))throw new IOException("HTTPS required");
  HttpsURLConnection c=(HttpsURLConnection)url.openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(12_000);c.setReadTimeout(15_000);c.setRequestProperty("User-Agent","HongzhongCoach-update");return c;
 }
 private static JSONObject latest()throws Exception{
  HttpsURLConnection c=connect(API);try{c.setRequestProperty("Accept","application/vnd.github+json");int status=c.getResponseCode();if(status==404)return null;if(status!=200)throw new IOException("Release HTTP "+status);
   try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buffer=new byte[8192];int n,total=0;while((n=in.read(buffer))>=0){total+=n;if(total>1_048_576)throw new IOException("Response too large");out.write(buffer,0,n);}return new JSONObject(out.toString("UTF-8"));}
  }finally{c.disconnect();}
 }
 private static boolean downloadHost(URL u){String host=u.getHost();return "https".equals(u.getProtocol())&&("github.com".equals(host)||"release-assets.githubusercontent.com".equals(host)||"objects.githubusercontent.com".equals(host));}
 private static HttpsURLConnection openAsset(String address)throws Exception{
  for(int i=0;i<4;i++){URL u=new URL(address);if(!downloadHost(u))throw new IOException("Unapproved asset host");HttpsURLConnection c=connect(address);int status=c.getResponseCode();if(status==200)return c;if(status>=300&&status<400){String loc=c.getHeaderField("Location");c.disconnect();if(loc==null)throw new IOException("Missing redirect");address=new URL(u,loc).toString();}else{c.disconnect();throw new IOException("Asset HTTP "+status);}}
  throw new IOException("Too many redirects");
 }
 private void download(String url,long expected,String hash){
  if(closed||!busy.compareAndSet(false,true))return;message("下载新版中，完成后会提示安装。");
  worker.execute(()->{File tmp=null;try{
   File dir=new File(activity.getCacheDir(),"updates");if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("Cannot prepare cache");
   tmp=File.createTempFile("apk-",".tmp",dir);MessageDigest sha=MessageDigest.getInstance("SHA-256");long count=0;
   HttpsURLConnection c=openAsset(url);
   try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(tmp)){byte[] b=new byte[64*1024];int n;while((n=in.read(b))>=0){if(closed)throw new IOException("Cancelled");count+=n;if(count>expected||count>MAX_APK)throw new IOException("Asset size mismatch");sha.update(b,0,n);out.write(b,0,n);}out.getFD().sync();}finally{c.disconnect();}
   StringBuilder hex=new StringBuilder();for(byte v:sha.digest())hex.append(String.format(Locale.ROOT,"%02x",v&255));
   if(count!=expected||!hash.equals(hex.toString()))throw new IOException("Asset SHA mismatch");
   File apk=new File(dir,"verified-"+hash.substring(0,12)+".apk");if(!tmp.renameTo(apk))throw new IOException("Cannot move verified APK");tmp=apk;
   PackageInfo current=installed();PackageInfo next=activity.getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(),Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES);
   if(next==null||!activity.getPackageName().equals(next.packageName)||code(next)<=code(current)||!signaturesMatch(current,next))throw new IOException("APK identity, version or signature mismatch");
   verified=apk;tmp=null;activity.runOnUiThread(()->{if(!closed&&!activity.isFinishing())new AlertDialog.Builder(activity).setTitle("APK 已通过校验").setMessage("确认进入系统安装器？").setNegativeButton("稍后",null).setPositiveButton("安装",(d,w)->installVerified()).show();});
  }catch(Exception e){if(tmp!=null)tmp.delete();message("下载或签名校验失败，现有应用不受影响。");}finally{busy.set(false);}});
 }
 private void installVerified(){
  if(closed||verified==null||!verified.isFile()){message("暂无已验证的更新包。");return;}
  if(!activity.getPackageManager().canRequestPackageInstalls()){new AlertDialog.Builder(activity).setTitle("允许安装更新").setMessage("Android 需要你在系统设置中允许此应用安装 APK。开启后返回并点击“安装已校验更新”。").setNegativeButton("取消",null).setPositiveButton("打开设置",(d,w)->activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())))).show();return;}
  Uri uri=FileProvider.getUriForFile(activity,activity.getPackageName()+".updates",verified);
  Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
  activity.startActivity(intent);
 }
 private void message(String text){activity.runOnUiThread(()->{if(!closed&&!activity.isFinishing())ToastProxy.show(activity,text);});}
 void shutdown(){closed=true;worker.shutdownNow();}
 private static final class ToastProxy{static void show(Context context,String text){android.widget.Toast.makeText(context,text,android.widget.Toast.LENGTH_LONG).show();}}
}
