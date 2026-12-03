export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = {"Cache-Control": "no-store"};

    const json = (data, status = 200) =>
      Response.json(data, {status, headers});

    if (request.method !== "GET") {
      return json({error: "Method not allowed"}, 405);
    }

    if (url.pathname === "/" ||
        url.pathname === "/health") {
      return json({
        service: "MBox Free",
        status: "online",
        version: "1.0.0",
        experimental: true
      });
    }

    if (!["/player_api.php", "/get.php"].includes(url.pathname)) {
      return json({error: "Not found"}, 404);
    }

    if (!env.FREE_USERNAME ||
        !env.FREE_PASSWORD ||
        !env.PLAYLIST_URL) {
      return json({error: "Server not configured"}, 503);
    }

    const username = url.searchParams.get("username");
    const password = url.searchParams.get("password");

    if (username !== env.FREE_USERNAME ||
        password !== env.FREE_PASSWORD) {
      return json({
        user_info: {
          auth: 0,
          status: "Disabled"
        }
      }, 401);
    }

    if (url.pathname === "/player_api.php") {
      if (url.searchParams.get("action")) {
        return json({error: "Unsupported action"}, 501);
      }

      return json({
        user_info: {
          username: username,
          auth: 1,
          status: "Active",
          exp_date: null,
          is_trial: "0"
        }
      });
    }

    try {
      const source = new URL(env.PLAYLIST_URL);

      if (source.protocol !== "https:") {
        return json({error: "Invalid playlist URL"}, 503);
      }

      const response = await fetch(source.toString());

      if (!response.ok) {
        return json({error: "Playlist unavailable"}, 502);
      }

      const playlist = await response.text();

      if (!playlist.startsWith("#EXTM3U")) {
        return json({error: "Invalid playlist"}, 502);
      }

      return new Response(playlist, {
        headers: {
          ...headers,
          "Content-Type": "audio/x-mpegurl; charset=utf-8"
        }
      });

    } catch {
      return json({error: "Playlist unavailable"}, 502);
    }
  }
};