export default {
 async fetch(request, env) {
  const u = new URL(request.url);
  const headers = {"Cache-Control":"no-store"};
  const json = (data,status=200)=>Response.json(data,{status,headers});
  if(request.method!=="GET") return json({error:"method not allowed"},405);
  if(u.pathname==="/health") return json({service:"MBox Free",experimental:true});
  if(!["/player_api.php","/get.php"].includes(u.pathname)) return json({error:"not found"},404);
  if(!env.FREE_USERNAME||!env.FREE_PASSWORD||!env.PLAYLIST_URL) return json({error:"not configured"},503);
  if(u.searchParams.get("username")!==env.FREE_USERNAME||u.searchParams.get("password")!==env.FREE_PASSWORD) return json({user_info:{auth:0,status:"Disabled"}},401);
  if(u.pathname==="/player_api.php"){
   if(u.searchParams.get("action")) return json({error:"unsupported action"},501);
   return json({user_info:{username:env.FREE_USERNAME,auth:1,status:"Active",exp_date:null,is_trial:"0"}});
  }
  try{
   const source=new URL(env.PLAYLIST_URL);
   if(source.protocol!=="https:") return json({error:"invalid playlist configuration"},503);
   const r=await fetch(source.toString());
   if(!r.ok) return json({error:"playlist unavailable"},502);
   const body=await r.text();
   if(!body.startsWith("#EXTM3U")) return json({error:"invalid playlist"},502);
   return new Response(body,{headers:{...headers,"Content-Type":"audio/x-mpegurl; charset=utf-8"}});
  }catch{return json({error:"playlist unavailable"},502);}
 }
};
