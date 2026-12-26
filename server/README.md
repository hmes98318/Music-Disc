# Lavalink Server Configuration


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

The exception is the local node of a bot that runs outside Docker: it reads the same file but cannot resolve `yt-cipher`. Set the `url` to `http://localhost:8001` (the published port) for it, and keep `http://yt-cipher:8001` for the Lavalink container.

### docker-compose.yml

Configure the `yt-cipher` service:

```yaml
services:
  yt-cipher:
    image: ghcr.io/kikkia/yt-cipher:master
    container_name: yt-cipher
    restart: always
    environment:
      - API_TOKEN=yt-cipher-token
    networks:
      - lavalink
    ports:
      - "8001:8001"
```

These two values must match exactly:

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

`application.yml` is tracked by git: do not commit your token. An invalid or expired token stops Lavalink from starting.

To obtain a refresh token for the first time, use release `1.18.2` (the snapshot version cannot do it):

1. Keep `enabled: true` and leave `refreshToken` unset.
2. Switch the plugin to the release and start Lavalink.
3. Check the logs and complete the OAuth authorization flow.
4. Copy the refresh token from the logs into `application.yml` under `tv`.
5. Switch the plugin back and restart Lavalink.

```bash
docker compose logs -f lavalink
```

Use a dedicated YouTube account instead of your primary account. OAuth requests may still be rate-limited or restricted.  
Requesting too often could get your account banned. **It’s better to use an idle YouTube account or create a new one.**  

---

## 4. Docker ports

Format:

```yaml
ports:
  - "<host port>:<container port>"
```

* `host port`: The port exposed on the Docker host.
* `container port`: The port used by the service inside the container.

Change only the `host port` when possible. Keep the `container port` at the service default. This makes the configuration easier to manage and keeps container-to-container connections unchanged.

Current configuration:

```yaml
services:
  yt-cipher:
    ports:
      - "8001:8001"

  lavalink:
    ports:
      - "2333:2333"
```

If a host port conflicts with another service, change only the value on the left:

```yaml
services:
  yt-cipher:
    ports:
      - "18001:8001"

  lavalink:
    ports:
      - "18333:2333"
```

Internal container connections remain unchanged:

```text
Lavalink -> http://yt-cipher:8001
Lavalink container port -> 2333
```

Each service must use a unique host port. Docker will fail to start if multiple services bind to the same host port.

---

## 5. Start the services

Run the commands in this `server` directory.

On Linux, create the plugin folder and give it to the Lavalink user (uid `322`) before the first start. Otherwise Docker creates `plugins/` as `root`, Lavalink cannot save its plugins there, and it starts without the YouTube plugin.

```bash
mkdir -p plugins
sudo chown -R 322:322 plugins
```

Start the services:

```bash
docker compose pull
docker compose up -d
docker compose ps
```

If Lavalink already runs and its log shows `Permission denied` for a file in `./plugins/`, run the `chown` command above, then restart it:

```bash
docker compose restart lavalink
```

View logs:

```bash
docker compose logs -f lavalink
```

```bash
docker compose logs -f yt-cipher
```

---
