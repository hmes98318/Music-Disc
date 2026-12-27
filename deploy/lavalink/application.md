# Lavalink Server Configuration

How to set up [`application.yml`](application.yml). To run Lavalink, see Docker Compose [alone](README.md) or [with the bot](../compose/README.md), or [Kubernetes](../k8s/README.md).

## 1. youtube-source

`yt-cipher` handles signature deciphering for YouTube playback URLs. Do not remove the `yt-cipher` service or the `plugins.youtube.remoteCipher` configuration.  

Configure the latest `youtube-source` release in `application.yml`:

```yaml
lavalink:
  plugins:
    - dependency: "dev.lavalink.youtube:youtube-plugin:1.18.2"
      snapshot: false
```

Check the [Releases](https://github.com/lavalink-devs/youtube-source/releases) page for newer versions before deployment.

> A snapshot version (the build of one commit) can take its place for a fix that is not released yet. The `application.yml` here uses the snapshot version `youtube-plugin:c1d8e4636ffa1ffa851d57d0879f0464901ac2f2` with `snapshot: true`. Its OAuth settings differ from the release: see section 3.

Disable Lavalink's built-in YouTube source:

```yaml
lavalink:
  server:
    sources:
      youtube: false
```

YouTube requests will then be handled by the `youtube-source` plugin.

---

## 2. yt-cipher

### application.yml

Update `plugins.youtube.remoteCipher`:

```yaml
plugins:
  youtube:
    enabled: true
    remoteCipher:
      url: "http://yt-cipher:8001"
      password: "yt-cipher-token"
      userAgent: "lavalink"
```

The `url` must use the Docker Compose service name `yt-cipher` and container port `8001`. Do not use `localhost` or the host port.

The exception is the local node of a bot that runs outside Docker: it reads its copy in `lavalink/` and cannot resolve `yt-cipher`. Set the `url` of that copy to `http://localhost:8001` (the published port), and keep `http://yt-cipher:8001` for the Lavalink container.

### API token

`yt-cipher` reads its token from `API_TOKEN` in the Compose file ([alone](compose.yaml) or [with the bot](../compose/compose.yaml)), or in [`lavalink.yaml`](../k8s/lavalink.yaml) on Kubernetes. These two values must match exactly:

```text
plugins.youtube.remoteCipher.password = yt-cipher.environment.API_TOKEN
```

The current example value is:

```text
yt-cipher-token
```

---

## 3. YouTube OAuth refreshToken

Set a `refreshToken`. Without one, YouTube is more likely to classify requests as automated or bot traffic.

```yaml
plugins:
  youtube:
    oauth:
      enabled: true
      refreshToken: "your-refresh-token"
```

The snapshot version in `application.yml` keeps a token per client. Put yours under `tv`:

```yaml
plugins:
  youtube:
    oauth:
      enabled: true
      tv:
        refreshToken: "your-refresh-token"
```

`ANDROID_VR` uses a separate token (`oauth.vr.refreshToken`). Without one it cannot play, so `application.yml` turns its playback off; set `clientOptions.ANDROID_VR.playback` to `true` after adding a token.

`application.yml` is tracked by git, so never commit it with your token in it. An invalid or expired token stops Lavalink from starting.

To obtain a refresh token for the first time, use release `1.18.2` (the snapshot version cannot do it):

1. Keep `enabled: true` and leave `refreshToken` unset.
2. Switch the plugin to the release and start Lavalink.
3. Check the logs and complete the OAuth authorization flow.
4. Copy the refresh token from the logs into `application.yml` under `tv`.
5. Switch the plugin back and restart Lavalink.

With Docker Compose, in the folder of your `compose.yaml`:

```bash
docker compose logs -f lavalink
```

Use a dedicated YouTube account instead of your primary account. OAuth requests may still be rate-limited or restricted.  
Requesting too often could get your account banned. **It’s better to use an idle YouTube account or create a new one.**
