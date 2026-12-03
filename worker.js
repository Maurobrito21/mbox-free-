const defaultCatalog = "https://raw.githubusercontent.com/Maurobrito21/mbox-free-/main/channels.json";
const headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"};
const json = (body, status = 200) => Response.json(body, {status, headers});

async function approvedChannels(env) {
  const url = new URL(env.CATALOG_URL || defaultCatalog);
  if (url.protocol !== "https:") throw new Error("Invalid catalog URL");
  const response = await fetch(url, {signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error("Catalog unavailable");
  const catalog = await response.json();
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.channels)) throw new Error("Invalid catalog");
  const ids = new Set();
  const groups = new Map();
  for (const c of catalog.channels) {
    if (!Number.isSafeInteger(c.id) || c.id < 1 || ids.has(c.id) ||
        !Number.isSafeInteger(c.categoryId) || c.categoryId < 1 ||
        ![c.name, c.category, c.authorization, c.territory].every(v => typeof v === "string" && v.trim() && !/[\r\n"]/.test(v)) ||
        ![c.url, c.officialUrl].every(v => typeof v === "string" && !/\s/.test(v) && new URL(v).protocol === "https:") ||
        (groups.has(c.categoryId) && groups.get(c.categoryId) !== c.category)) throw new Error("Invalid channel");
    if (c.tsUrl && new URL(c.tsUrl).protocol !== "https:") throw new Error("Invalid TS source");
    ids.add(c.id);
    groups.set(c.categoryId, c.category);
  }
  return {channels: catalog.channels, groups};
}

function account(u, env) {
  const now = new Date();
  return {
    user_info: {username: env.FREE_USERNAME, auth: 1, status: "Active",
      exp_date: null, is_trial: "0", allowed_output_formats: ["m3u8"]},
    server_info: {url: u.hostname, port: u.port || (u.protocol === "https:" ? "443" : "80"),
      https_port: u.protocol === "https:" ? (u.port || "443") : "443", server_protocol: u.protocol.slice(0,-1),
      timezone: "UTC", timestamp_now: Math.floor(now.getTime()/1000), time_now: now.toISOString().slice(0,19).replace("T"," ")}
  };
}

async function handle(request, env) {
  const u = new URL(request.url);
  if (!["GET", "HEAD"].includes(request.method)) return json({error:"method not allowed"},405);
  if (["/","/health"].includes(u.pathname)) return json({service:"MBox Free",status:"online",version:"1.1.1",experimental:true});
  const live = /^\/(?:live\/)?([^/]+)\/([^/]+)\/(\d+)(?:\.(?:m3u8|ts))?$/.exec(u.pathname);
  if (!live && !["/player_api.php","/get.php"].includes(u.pathname)) return json({error:"not found"},404);
  if (!env.FREE_USERNAME || !env.FREE_PASSWORD) return json({error:"not configured"},503);
  let user = u.searchParams.get("username"), pass = u.searchParams.get("password");
  if (live) {
    try { user = decodeURIComponent(live[1]); pass = decodeURIComponent(live[2]); }
    catch { return json({error:"invalid path"},400); }
  }
  const action = u.searchParams.get("action");
  if (user !== env.FREE_USERNAME || pass !== env.FREE_PASSWORD) {
    const probe = u.pathname === "/player_api.php" && user === null && pass === null && !action;
    return json({user_info:{auth:0,status:"Disabled"}},probe ? 200 : 401);
  }
  if (u.pathname === "/player_api.php") {
    if (!action) return json(account(u,env));
    if (["get_vod_categories","get_vod_streams","get_series_categories","get_series"].includes(action)) return json([]);
    if (!["get_live_categories","get_live_streams"].includes(action)) return json({error:"unsupported action"},501);
  }
  // Retain the existing standalone playlist configured by the operator.
  if (u.pathname === "/get.php" && env.PLAYLIST_URL) {
    try {
      const source = new URL(env.PLAYLIST_URL);
      if (source.protocol !== "https:") return json({error:"invalid playlist URL"},503);
      const upstream = await fetch(source, {signal: AbortSignal.timeout(10000)});
      if (!upstream.ok) return json({error:"playlist unavailable"},502);
      const playlist = await upstream.text();
      if (!playlist.startsWith("#EXTM3U")) return json({error:"invalid playlist"},502);
      return new Response(playlist,{headers:{...headers,"Content-Type":"audio/x-mpegurl; charset=utf-8"}});
    } catch { return json({error:"playlist unavailable"},502); }
  }
  let catalog;
  try { catalog = await approvedChannels(env); }
  catch { return json({error:"approved catalog unavailable"},502); }
  const {channels, groups} = catalog;
  if (live) {
    const channel = channels.find(c => c.id === Number(live[3]));
    if (!channel) return json({error:"unknown stream"},404);
    const target = u.pathname.endsWith(".m3u8") ? channel.url : (channel.tsUrl || channel.url);
    return new Response(null,{status:302,headers:{...headers,Location:target}});
  }
  if (u.pathname === "/get.php") {
    const lines = channels.flatMap(c => [`#EXTINF:-1 group-title="${c.category}",${c.name}`,c.url]);
    return new Response(["#EXTM3U",...lines,""].join("\n"),{headers:{...headers,"Content-Type":"audio/x-mpegurl; charset=utf-8"}});
  }
  if (action === "get_live_categories") return json(Array.from(groups, ([id,name]) => ({
    category_id:String(id), category_name:name, parent_id:0
  })));
  const group = u.searchParams.get("category_id");
  return json(channels.filter(c => !group || group === "0" || String(c.categoryId) === group).map((c,i) => ({
    num:i+1, name:c.name, stream_type:"live", stream_id:c.id, stream_icon:"", epg_channel_id:null,
    category_id:String(c.categoryId), tv_archive:0, direct_source:c.url
  })));
}

export default {
  async fetch(request, env) {
    const response = await handle(request, env);
    return request.method === "HEAD" ? new Response(null,response) : response;
  }
};
