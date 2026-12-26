// Shared release selection contract; native updater independently verifies APK identity/signature.
function version(s){const m=/^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(s??'');return m?m.slice(1).map(Number):null}
export function newer(tag,current){const a=version(tag),b=version(current);if(!a||!b)return false;for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return false}
export function releaseCandidate(release,current){
 if(!release||release.draft||release.prerelease||!newer(release.tag_name,current))return null;
 const tag='v'+version(release.tag_name).join('.');
 const candidates=(release.assets??[]).filter(a=>a.name==='hongzhong-coach-'+tag+'-arm64-v8a.apk'&&/^sha256:[a-f0-9]{64}$/i.test(a.digest??'')&&Number.isSafeInteger(a.id)&&a.id>0&&Number.isSafeInteger(a.size)&&a.size>0&&a.size<=150_000_000);
 if(candidates.length!==1)return null;
 return {tag,id:candidates[0].id,sha256:candidates[0].digest.slice(7).toLowerCase(),size:candidates[0].size};
}
