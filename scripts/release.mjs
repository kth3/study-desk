import {zipSync,unzipSync} from "fflate";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
const version=JSON.parse(readFileSync("package.json","utf8")).version;
const root="study-desk-"+version+"/";
const entries={};
function add(source,name){
 const data=readFileSync(source);
 if(!name.endsWith(".png")){
  const text=data.toString("utf8");
  assert.doesNotMatch(text,/\b[A-Za-z]:[\\/]+Users[\\/]|\bgh[pors]_[\w-]{24,}|\bsk-[a-zA-Z0-9_\-]{24,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/,"Sensitive content in "+name);
 }
 entries[root+name]=data;
}
for(const file of ["README.md","LICENSE","docs/design.md","docs/coach.md","docs/testing.md","docs/dashboard.png","docs/classroom.png"])add(file,file);
for(const file of ["Install.cmd","Install.ps1","Unregister.ps1"])add("install/"+file,file);
for(const file of ["THIRD-PARTY.txt","host/desk.cjs","host/coach.cjs","extension/index.html","extension/app.js","extension/manifest.json","extension/styles.css","extension/worker.js",...[16,32,48,128].map(n=>"extension/icon"+n+".png")])add("dist/"+file,file);
const data=zipSync(entries,{level:9,mtime:new Date(2026,0,1)});
const files=unzipSync(data);
for(const [name,source] of Object.entries(entries))assert.ok(source.equals(files[name]),name);
mkdirSync("release",{recursive:true});
const name="study-desk-"+version+"-windows.zip";
const digest=createHash("sha256").update(data).digest("hex");
writeFileSync("release/"+name,data);
writeFileSync("release/SHA256SUMS",digest+"  "+name+"\n");
console.log(Object.keys(files).length+" allowlisted entries · "+name+"\n"+digest);
